import { db } from "@backend/db/db";
import { settleDividends } from "@backend/modules/dividends/services/dividends.service";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { meRouter } from "@backend/modules/users/me.user_app.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Profit and loss over a year, on a history small enough to check by hand.
// "Today" is 31 Dec 2025; 1Y starts from the close on 31 Dec 2024.
//
//   1 Jan 2024  ₹1,00,000 put in
//   2 Jan 2024  100 PALPHA at ₹500; settled for ₹50,050 (₹50 of charges, before the year)
//   3 Mar 2025  10 PBETA at ₹1,000; settled for ₹10,020 (₹20 of charges)
//   2 Jun 2025  40 PALPHA sold at ₹700 (₹28,000); settled for ₹27,970 (₹30 of charges)
//   1 Aug 2025  ₹5 a share dividend on the 60 PALPHA left: ₹300, to the bank
//   15 Sep 2025 F&O loses ₹2,000 (kept apart unless the header counts it)
//   PALPHA ₹600 on 31 Dec 2024 and ₹650 today; PBETA ₹1,100 today.
//
// Over the year:
//   PALPHA  sold: ₹28,000 − 40 × ₹600 (their worth when the year starts) = ₹4,000
//           held: 60 × (₹650 − ₹600) = ₹3,000; dividends ₹300 → ₹7,300
//   PBETA   held: ₹11,000 − ₹10,000 = ₹1,000
//   Charges ₹50 → made ₹8,250: worth ₹1,09,950 at the start (60,000 + 49,950 of
//   cash), ₹1,15,900 today (50,000 + 65,900), ₹300 taken out to the bank and
//   ₹2,000 to F&O. With F&O counted, it is a loss in the total instead: ₹6,250.

const PALPHA = "INETP1A01011";
const PBETA = "INETP2B01012";
const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI p1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,50050.000000,0.000000,49950.000000",
	"Net settlement for Equity with settlement number: 2,2025-03-04,NSE-EQ - Z,Book Voucher,10020.000000,0.000000,39930.000000",
	"Net settlement for Equity with settlement number: 3,2025-06-03,NSE-EQ - Z,Book Voucher,0.000000,27970.000000,67900.000000",
	"Net obligation for Equity F&O,2025-09-15,NSE-F&O - Z,Book Voucher,2000.000000,0.000000,65900.000000",
	"Closing Balance,,,,,,65900.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`PALPHA,${PALPHA},2024-01-02,NSE,EQ,EQ,buy,false,100,500,P1,Q1,2024-01-02T10:00:00`,
	`PBETA,${PBETA},2025-03-03,NSE,EQ,EQ,buy,false,10,1000,P2,Q2,2025-03-03T10:00:00`,
	`PALPHA,${PALPHA},2025-06-02,NSE,EQ,EQ,sell,false,40,700,P3,Q3,2025-06-02T10:00:00`,
].join("\n");

/** What "How the money moved" calls made: worth at the end and taken out, less worth at the start and put in. */
const madeIn = (m: Returns["moved"]) =>
	Number(m.closing) +
	Number(m.takenOut) -
	Number(m.opening) -
	Number(m.putIn) -
	Number(m.fno ?? 0);

describe("Profit and loss", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let me: RouterClient<typeof meRouter>;
	let accountId: string;
	const scope = () => ({ kind: "account" as const, id: accountId });
	const idOf = async (isin: string) =>
		(await db.instruments.where({ isin }).select("id").take()).id;
	const prices = async (isin: string, points: [string, number][]) => {
		const instrumentId = await idOf(isin);
		await db.priceBars.createMany(
			points.map(([barDate, close]) => ({
				instrumentId,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
	};

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-12-31");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		me = createRouterClient(meRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Prakash" }))
			.id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Prakash · Zerodha",
			})
		).id;
		for (const [fileName, text] of [
			["ledger.csv", LEDGER],
			["tradebook.csv", TRADEBOOK],
		] as const)
			await imports.apply({
				accountId,
				fileName,
				contentBase64: Buffer.from(text).toString("base64"),
			});
		await prices(PALPHA, [
			["2024-01-02", 500],
			["2024-12-31", 600],
			["2025-06-02", 700],
			["2025-12-31", 650],
		]);
		await prices(PBETA, [
			["2025-03-03", 1000],
			["2025-12-31", 1100],
		]);
		await db.corporateActions.create({
			instrumentId: await idOf(PALPHA),
			rawText: "test",
			confidence: "high",
			source: "nse",
			state: "applies",
			actionType: "dividend",
			exDate: "2025-08-01",
			amountPerShare: "5",
		});
		await settleDividends(accountId);
		// The series cache, not the market's prices version (see AGENTS.md).
		clearSeriesCache();
	});
	afterEach(() => unfix());

	it("splits the year into sales, holdings, dividends and charges, adding up to what the Overview calls made", async () => {
		const pnl = await money.pnl({ scope: scope(), period: "1y" });
		expect(pnl.window).toMatchObject({ since: "2024-12-31", to: "2025-12-31" });
		expect(pnl.made).toBe("8250.00");
		expect(pnl.parts).toEqual({
			realised: "4000.00",
			unrealised: "4000.00",
			dividends: "300.00",
			interest: "0.00",
			charges: "50.00",
			fno: null,
			other: "0.00",
		});
		expect(pnl.chargesApart).toBeNull();

		const returns = await money.returns({ scope: scope(), period: "1y" });
		expect(madeIn(returns.moved)).toBeCloseTo(Number(pnl.made), 2);
		expect(returns.moved.fees).toBe(pnl.parts.charges);
		expect(returns.moved.dividends).toBe(pnl.parts.dividends);

		// The biggest loss first: here both made something, PBETA least.
		expect(
			pnl.scripts.map((s) => [
				s.symbol,
				s.made,
				s.realised,
				s.unrealised,
				s.dividends,
				s.held,
				s.costKnown,
			]),
		).toEqual([
			["PBETA", "1000.00", "0.00", "1000.00", "0.00", true, true],
			["PALPHA", "7300.00", "4000.00", "3000.00", "300.00", true, true],
		]);
		// Each script's charges are its own: ₹20 on the buy of PBETA, ₹30 on the sale of PALPHA.
		expect(pnl.scripts.map((s) => [s.symbol, s.charges])).toEqual([
			["PBETA", "20.00"],
			["PALPHA", "30.00"],
		]);
		// No holdings statement named a sector: both are under "not known".
		expect(pnl.sectors).toEqual([
			{
				sector: null,
				scripts: 2,
				made: "8300.00",
				realised: "4000.00",
				unrealised: "4000.00",
				dividends: "300.00",
			},
		]);
	});

	it("over the whole history counts each sale against what was paid", async () => {
		const pnl = await money.pnl({ scope: scope(), period: "all" });
		// PALPHA: ₹28,000 − 40 × ₹500; 60 × ₹150 held; ₹300. PBETA ₹1,000. Charges ₹100.
		expect(pnl.parts).toMatchObject({
			realised: "8000.00",
			unrealised: "10000.00",
			dividends: "300.00",
			charges: "100.00",
			other: "0.00",
		});
		const returns = await money.returns({ scope: scope(), period: "all" });
		expect(Number(pnl.made)).toBeCloseTo(madeIn(returns.moved), 2);
		expect(pnl.made).toBe("18200.00");
	});

	it("groups scripts by the sector that counts for them", async () => {
		await db.instruments.where({ isin: PALPHA }).update({ sector: "Banks" });
		clearSeriesCache();
		const pnl = await money.pnl({ scope: scope(), period: "1y" });
		expect(pnl.sectors.map((s) => [s.sector, s.made])).toEqual([
			["Banks", "7300.00"],
			[null, "1000.00"],
		]);
		expect(pnl.scripts.find((s) => s.symbol === "PALPHA")?.sector).toBe(
			"Banks",
		);
	});

	it("with equity alone, counts the shares without the cash that paid the charges", async () => {
		await me.setView({ kinds: ["equity"] });
		const pnl = await money.pnl({ scope: scope(), period: "1y" });
		const returns = await money.returns({ scope: scope(), period: "1y" });
		expect(Number(pnl.made)).toBeCloseTo(madeIn(returns.moved), 2);
		expect(pnl.made).toBe("8300.00");
		expect(pnl.parts).toMatchObject({ charges: "0.00", other: "0.00" });
		expect(pnl.chargesApart).toBe("50.00");
	});

	it("names F&O's result as a part only when the header counts it in the return", async () => {
		await me.setView({ kinds: ["equity", "fno", "commodity"] });
		const pnl = await money.pnl({ scope: scope(), period: "1y" });
		const returns = await money.returns({ scope: scope(), period: "1y" });
		expect(Number(pnl.made)).toBeCloseTo(madeIn(returns.moved), 2);
		expect(pnl.made).toBe("6250.00");
		expect(pnl.parts).toMatchObject({
			realised: "4000.00",
			unrealised: "4000.00",
			fno: "-2000.00",
			other: "0.00",
		});
	});

	it("shows nothing of an account the caller cannot see", async () => {
		const stranger = await createUserAndLogin();
		const theirs = createRouterClient(moneyRouter, { context: stranger });
		await expect(
			theirs.pnl({ scope: scope(), period: "1y" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});
