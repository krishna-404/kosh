import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// What selling did, on sales small enough to check by hand. "Today" is 1 Jan 2025.
//
//   ALPHAX  bought 100 at ₹500 on 2 Jan 2024; sold 40 at ₹550 on 1 Jul (₹22,000).
//           Closes at ₹600: the 40 kept would be ₹24,000 — selling cost ₹2,000.
//   BETAX   bought 50 at ₹200 on 2 Jan 2024; sold all 50 at ₹240 on 1 Mar (₹12,000).
//           A 1:1 bonus on 3 Jun makes them 100; ₹5 a share paid on 1 Aug (₹500; the
//           ₹3 on the day of the sale was the seller's). Closes at ₹100: ₹10,000 + ₹500
//           kept — selling saved ₹1,500.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	money: createRouterClient(moneyRouter, { context }),
});

// Shares no other test file uses: test files run side by side, each inside its own
// open transaction, and two of them adding the same new share would wait on each other.
const ALPHAX = "INETM1A01011";
const BETAX = "INETM2B01012";
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAX,${ALPHAX},2024-01-02,NSE,EQ,EQ,buy,false,100,500,T1,O1,2024-01-02T10:00:00`,
	`BETAX,${BETAX},2024-01-02,NSE,EQ,EQ,buy,false,50,200,T2,O2,2024-01-02T10:00:00`,
	`BETAX,${BETAX},2024-03-01,NSE,EQ,EQ,sell,false,50,240,T3,O3,2024-03-01T10:00:00`,
	`ALPHAX,${ALPHAX},2024-07-01,NSE,EQ,EQ,sell,false,40,550,T4,O4,2024-07-01T10:00:00`,
].join("\n");

describe("What selling did", () => {
	let anil: ReturnType<typeof as>;
	let account: string;
	let unfix: () => void;
	const idOf = async (isin: string) =>
		(await db.instruments.where({ isin }).select("id").take()).id;
	const scope = () => ({ scope: { kind: "account" as const, id: account } });

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		const holder = await anil.portfolio.createPerson({ displayName: "Anil" });
		account = (
			await anil.portfolio.createAccount({
				personId: holder.id,
				broker: "zerodha",
				label: "Anil · Zerodha",
			})
		).id;
		await anil.imports.apply({
			accountId: account,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});

		const alphax = await idOf(ALPHAX);
		const betax = await idOf(BETAX);
		await db.priceBars.createMany([
			{
				instrumentId: alphax,
				barDate: "2024-12-31",
				close: "600",
				source: "test",
			},
			{
				instrumentId: betax,
				barDate: "2024-12-31",
				close: "100",
				source: "test",
			},
		]);
		const action = {
			instrumentId: betax,
			rawText: "test",
			confidence: "high",
			source: "nse",
			state: "applies",
		};
		await db.corporateActions.createMany([
			{
				...action,
				actionType: "bonus",
				exDate: "2024-06-03",
				quantityFactor: "2",
			},
			{
				...action,
				actionType: "dividend",
				exDate: "2024-08-01",
				amountPerShare: "5",
			},
			{
				...action,
				actionType: "dividend",
				exDate: "2024-03-01",
				amountPerShare: "3",
			},
		]);
		// The series cache, not the market's prices version (see AGENTS.md).
		clearSeriesCache();
	});
	afterEach(() => unfix());

	it("sets each sale against the same shares kept, through a bonus and its dividends", async () => {
		const sold = await anil.money.sold(scope());
		expect(
			sold.scripts.map((s) => [
				s.symbol,
				s.stillHeld,
				s.soldFor,
				s.worthToday,
				s.dividends,
				s.result,
			]),
		).toEqual([
			["ALPHAX", true, "22000.00", "24000.00", "0.00", "-2000.00"],
			["BETAX", false, "12000.00", "10000.00", "500.00", "1500.00"],
		]);
		const betax = sold.scripts.find((s) => s.symbol === "BETAX");
		expect(betax).toMatchObject({
			sales: 1,
			firstSold: "2024-03-01",
			quantity: "50",
			soldFrom: [{ accountId: account, label: "Anil · Zerodha" }],
			priceDate: "2024-12-31",
		});
		expect(betax?.sinceSold).toBeCloseTo(10500 / 12000 - 1, 12);

		// Added up: ₹500 more had both been kept.
		expect(sold.total).toEqual({
			soldFor: "34000.00",
			worthToday: "34000.00",
			dividends: "500.00",
			result: "-500.00",
			saved: 1,
			cost: 1,
			unpriced: 0,
		});
	});

	it("leaves a script with no price today out of the sum, and says so", async () => {
		await db.priceBars.where({ instrumentId: await idOf(BETAX) }).delete();
		clearSeriesCache();
		const sold = await anil.money.sold(scope());
		expect(sold.scripts.find((s) => s.symbol === "BETAX")).toMatchObject({
			worthToday: null,
			result: null,
			sinceSold: null,
		});
		expect(sold.total).toMatchObject({ soldFor: "22000.00", unpriced: 1 });
	});

	it("answers only for accounts the caller can see", async () => {
		const session = await createUserAndLogin();
		await db.users
			.where({ id: session.user.id })
			.update({ emailVerified: true });
		const stranger = as(session);
		await expect(stranger.money.sold(scope())).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		expect((await stranger.money.sold({})).scripts).toEqual([]);

		await anil.access.grant({
			target: { accountId: account },
			email: stranger.email,
			level: "view",
		});
		expect((await stranger.money.sold(scope())).total.result).toBe("-500.00");
	});
});
