import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { meRouter } from "@backend/modules/users/me.user_app.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The header's F&O kind beside equity and commodity: F&O's result becomes
// part of the account's return instead of money moved out of the shares.
// Made-up account, share and amounts:
//
//    3 Jan 2022   ₹1,00,000 put in
//    4 Jan        100 NFTYKN bought at ₹500 (settled on the 5th)
//   15 Mar        F&O day: −₹3,000
//   15 Jun        F&O day: +₹1,000
//   30 Dec        NFTYKN at ₹600: shares ₹60,000, cash ₹48,000
//
// NIFTY 50 (made-up closes): 100 on 3 Jan, 15 Mar and 14 Apr, 80 on 15 Jun and
// 15 Jul, 110 on 30 Dec.

const NFTYKN = "INETN1A01011";
const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI n1,2022-01-03,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2022-01-05,NSE-EQ - Z,Book Voucher,50000.000000,0.000000,50000.000000",
	"Net obligation for Equity F&O,2022-03-15,NSE-F&O - Z,Book Voucher,3000.000000,0.000000,47000.000000",
	"Net obligation for Equity F&O,2022-06-15,NSE-F&O - Z,Book Voucher,0.000000,1000.000000,48000.000000",
	"Closing Balance,,,,,,48000.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`NFTYKN,${NFTYKN},2022-01-04,NSE,EQ,EQ,buy,false,100,500,N1,M1,2022-01-04T10:00:00`,
].join("\n");

describe("F&O counted in the return, from the header", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let me: RouterClient<typeof meRouter>;
	let portfolio: RouterClient<typeof portfolioRouter>;
	let accountId: string;

	const prices = async (instrumentId: string, points: [string, number][]) => {
		await db.priceBars.createMany(
			points.map(([barDate, close]) => ({
				instrumentId,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
		clearSeriesCache();
	};
	const idOf = async (where: { isin: string } | { slug: string }) =>
		(await db.instruments.where(where).select("id").take()).id;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2023-01-02");
		clearSeriesCache();
		const context = defaultContext;
		portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		me = createRouterClient(meRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Nalini" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Nalini · Zerodha",
			})
		).id;
		const file = (fileName: string, text: string) => ({
			accountId,
			fileName,
			contentBase64: Buffer.from(text).toString("base64"),
		});
		await imports.apply(file("ledger.csv", LEDGER));
		await imports.apply(file("tradebook.csv", TRADEBOOK));
		await prices(await idOf({ isin: NFTYKN }), [
			["2022-01-04", 500],
			["2022-12-30", 600],
		]);
		await prices(await idOf({ slug: "nifty50" }), [
			["2022-01-03", 100],
			["2022-03-15", 100],
			["2022-04-14", 100],
			["2022-06-15", 80],
			["2022-07-15", 80],
			["2022-12-30", 110],
		]);
	});
	afterEach(() => unfix());

	const returns = () =>
		money.returns({ scope: { kind: "account", id: accountId }, period: "all" });
	// What the money made, as the Overview reads it.
	const made = (m: Awaited<ReturnType<typeof returns>>["moved"]) =>
		Number(m.closing) +
		Number(m.takenOut) -
		Number(m.opening) -
		Number(m.putIn);
	const handOvers = (r: Awaited<ReturnType<typeof returns>>) =>
		r.trail.flows
			.filter((f) => f.what.startsWith("Cash moved between"))
			// The trail's signs are the investor's pocket; these are into the shares.
			.map((f) => [f.date, -Number(f.amount)]);

	it("keeps F&O apart by default: its cash while it trades, the shares' otherwise", async () => {
		expect((await me.view()).view.kinds).toEqual(["equity", "commodity"]);
		const r = await returns();
		expect(r.value).toBe("108000.00");
		// The cash goes to F&O on each F&O day and comes back 30 days later:
		// ₹50,000 out on 15 Mar, ₹47,000 back on 14 Apr, out again on 15 Jun,
		// ₹48,000 back on 15 Jul. Only the net, ₹2,000 out, is taken out.
		expect(handOvers(r)).toEqual([
			["2022-03-15", -50000],
			["2022-04-14", 47000],
			["2022-06-15", -47000],
			["2022-07-15", 48000],
		]);
		expect(r.moved).toMatchObject({
			putIn: "100000.00",
			takenOut: "2000.00",
			priceGains: "10000.00",
		});
		expect(r.moved.fnoGain).toBeUndefined();
		expect(made(r.moved)).toBeCloseTo(10000, 2);
		// The baseline moved with the cash: 1,000 units on 3 Jan, 500 out and 470
		// back at 100, 587.5 out and 600 back at 80 — 982.5 units at 110.
		expect(r.benchmarks.find((b) => b.slug === "nifty50")?.value).toBe(
			"108075.00",
		);
	});

	it("the owner can say the cash is always the shares': F&O's own lines are the money moved", async () => {
		await portfolio.setCashFor({ accountId, cashFor: "shares" });
		const r = await returns();
		expect(handOvers(r)).toEqual([
			["2022-03-15", -3000],
			["2022-06-15", 1000],
		]);
		expect(r.moved).toMatchObject({
			putIn: "100000.00",
			takenOut: "2000.00",
			priceGains: "10000.00",
		});
		expect(r.value).toBe("108000.00");
	});

	it("or always F&O's: only the shares count, bought with F&O's cash", async () => {
		await portfolio.setCashFor({ accountId, cashFor: "fno" });
		const r = await returns();
		expect(r.value).toBe("60000.00");
		expect(handOvers(r)).toEqual([["2022-01-04", 50000]]);
		expect(r.moved).toMatchObject({ putIn: "50000.00", takenOut: "0.00" });
		expect(made(r.moved)).toBeCloseTo(10000, 2);
	});

	it("only an owner says whose the cash is", async () => {
		const other = await createUserAndLogin();
		const theirs = createRouterClient(portfolioRouter, { context: other });
		await expect(
			theirs.setCashFor({ accountId, cashFor: "shares" }),
		).rejects.toThrow();
	});

	it("counts F&O's result in the return when F&O is on with equity and commodity", async () => {
		const apart = await returns();
		await me.setView({ kinds: ["equity", "fno", "commodity"] });
		const r = await returns();

		// The account as stated: the same value, but F&O's −₹2,000 is now part of what it made.
		expect(r.value).toBe(apart.value);
		expect(r.moved.fnoGain).toBe("-2000.00");
		expect(r.moved.priceGains).toBe(apart.moved.priceGains);
		expect(r.moved.putIn).toBe("100000.00");
		expect(r.moved.takenOut).toBe("0.00");
		expect(made(apart.moved)).toBeCloseTo(10000, 2);
		expect(made(r.moved) - made(apart.moved)).toBeCloseTo(-2000, 2);

		// The return falls with F&O's loss in it.
		expect(r.xirr).not.toBeNull();
		expect(r.xirr as number).toBeLessThan(apart.xirr as number);

		// The baseline gets only the money put in: F&O no longer moves money in or out of it.
		expect(r.benchmarks.find((b) => b.slug === "nifty50")?.value).toBe(
			"110000.00",
		);
		expect(handOvers(r)).toEqual([]);

		// F&O's own card still adds up F&O.
		const fno = await money.fno({
			scope: { kind: "account", id: accountId },
			period: "all",
		});
		expect(fno.net).toBe("-2000.00");
	});

	it("keeps F&O apart beside a sleeve of holdings, which has no cash to hold it", async () => {
		await me.setView({ kinds: ["equity", "fno"] });
		const r = await returns();
		expect(r.value).toBe("60000.00");
		expect(r.moved.putIn).toBe("50000.00");
		expect(handOvers(r)).toEqual([]);
		expect(r.moved.fnoGain).toBeUndefined();
	});
});
