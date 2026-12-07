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

// What selling did, judged twice, on sales small enough to check by hand.
// "Today" is 1 Jan 2025. All three shares are bought on 4 Jan 2024; NIFTY is
// 100 that day, 110 on 4 Mar and 115 on 2 Jul.
//
// While held (the same money in NIFTY, out on the sale day):
//   BETAX   50 for ₹10,000; ₹3 a share going into 4 Mar (₹150, the seller's); sold
//           4 Mar for ₹12,000. NIFTY: 100 units less ₹150 out at 110 → 98.64 × 110
//           = ₹10,850. Ahead ₹1,150 (21.5% against 10%).
//   ALPHAX  40 of 100 (₹20,000 of ₹50,000) sold 2 Jul for ₹22,000. NIFTY: 200 units
//           × 115 = ₹23,000. Behind ₹1,000 (10% against 15%).
//
// After the sale (against the portfolio's time-weighted growth):
//   The portfolio is ₹60,000 after 4 Mar; on 2 Jul it is 60 ALPHAX at ₹550 + 10
//   GAMMAX at ₹1,000 = ₹43,000 with ₹22,000 out (+8.33%); on 31 Dec 60 × 700 +
//   10 × 960 = ₹51,600 (+20%). So a rupee grew 1.3× after 4 Mar, 1.2× after 2 Jul.
//   BETAX   kept: a 1:1 bonus makes 100 at ₹100 = ₹10,000, + ₹5 a share on 1 Aug
//           (₹500) = ₹10,500. In the portfolio: ₹12,000 × 1.3 = ₹15,600. Paid off ₹5,100.
//   ALPHAX  kept: 40 × ₹700 = ₹28,000. In the portfolio: ₹22,000 × 1.2 = ₹26,400.
//           Sold too soon by ₹1,600.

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
const GAMMAX = "INETM3C01013";
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAX,${ALPHAX},2024-01-04,NSE,EQ,EQ,buy,false,100,500,T1,O1,2024-01-04T10:00:00`,
	`BETAX,${BETAX},2024-01-04,NSE,EQ,EQ,buy,false,50,200,T2,O2,2024-01-04T10:00:00`,
	`GAMMAX,${GAMMAX},2024-01-04,NSE,EQ,EQ,buy,false,10,1000,T3,O3,2024-01-04T10:00:00`,
	`BETAX,${BETAX},2024-03-04,NSE,EQ,EQ,sell,false,50,240,T4,O4,2024-03-04T10:00:00`,
	`ALPHAX,${ALPHAX},2024-07-02,NSE,EQ,EQ,sell,false,40,550,T5,O5,2024-07-02T10:00:00`,
].join("\n");

describe("What selling did", () => {
	let anil: ReturnType<typeof as>;
	let account: string;
	let unfix: () => void;
	const idOf = async (where: { isin: string } | { slug: string }) =>
		(await db.instruments.where(where).select("id").take()).id;
	const scope = () => ({ scope: { kind: "account" as const, id: account } });
	const prices = async (
		where: { isin: string } | { slug: string },
		bars: [string, number][],
	) => {
		const instrumentId = await idOf(where);
		await db.priceBars.createMany(
			bars.map(([barDate, close]) => ({
				instrumentId,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
	};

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

		await prices({ isin: ALPHAX }, [
			["2024-01-04", 500],
			["2024-07-02", 550],
			["2024-12-31", 700],
		]);
		await prices({ isin: BETAX }, [
			["2024-01-04", 200],
			["2024-03-04", 240],
			["2024-12-31", 100],
		]);
		await prices({ isin: GAMMAX }, [
			["2024-01-04", 1000],
			["2024-12-31", 960],
		]);
		// Days no other test prices NIFTY on: two tests adding the same day's price wait on each other.
		await prices({ slug: "nifty50" }, [
			["2024-01-04", 100],
			["2024-03-04", 110],
			["2024-07-02", 115],
		]);
		const action = {
			instrumentId: await idOf({ isin: BETAX }),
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
				exDate: "2024-03-04",
				amountPerShare: "3",
			},
		]);
		// The series cache, not the market's prices version (see AGENTS.md).
		clearSeriesCache();
	});
	afterEach(() => unfix());

	it("sets each sale's time held against the same money in NIFTY", async () => {
		const sold = await anil.money.sold(scope());
		// The newest sale first.
		expect(sold.scripts.map((s) => [s.symbol, s.stillHeld, s.soldFor])).toEqual(
			[
				["ALPHAX", true, "22000.00"],
				["BETAX", false, "12000.00"],
			],
		);
		const [alphax, betax] = sold.scripts;
		expect(betax?.held).toMatchObject({
			boughtFor: "10000.00",
			firstBought: "2024-01-04",
			dividends: "150.00",
			gain: "2150.00",
			sameInBaseline: "10850.00",
			vsBaseline: "1150.00",
		});
		expect(betax?.held?.change).toBeCloseTo(0.215, 12);
		expect(betax?.held?.baselineChange).toBeCloseTo(0.1, 12);
		expect(alphax?.held).toMatchObject({
			boughtFor: "20000.00",
			sameInBaseline: "23000.00",
			vsBaseline: "-1000.00",
		});
		expect(sold.total.held).toMatchObject({
			boughtFor: "30000.00",
			soldFor: "34000.00",
			dividends: "150.00",
			sameInBaseline: "33850.00",
			vsBaseline: "150.00",
			ahead: 1,
			behind: 1,
			unknown: 0,
		});
		// ₹34,150 back on ₹30,000 paid, against ₹34,000 the same way in NIFTY.
		expect(sold.total.held.change).toBeCloseTo(4150 / 30000, 12);
		expect(sold.total.held.baselineChange).toBeCloseTo(4000 / 30000, 12);
	});

	it("sets what the shares did after the sale against the portfolio over the same days", async () => {
		const sold = await anil.money.sold(scope());
		const [alphax, betax] = sold.scripts;
		expect(betax?.after).toMatchObject({
			worthToday: "10000.00",
			dividends: "500.00",
			kept: "10500.00",
			inPortfolio: "15600.00",
			result: "5100.00",
		});
		expect(betax?.after.keptChange).toBeCloseTo(-0.125, 12);
		expect(betax?.after.portfolioChange).toBeCloseTo(0.3, 9);
		expect(alphax?.after).toMatchObject({
			kept: "28000.00",
			inPortfolio: "26400.00",
			result: "-1600.00",
		});
		expect(betax).toMatchObject({
			sales: 1,
			firstSold: "2024-03-04",
			quantity: "50",
			soldFrom: [{ accountId: account, label: "Anil · Zerodha" }],
			priceDate: "2024-12-31",
		});
		expect(sold.total.after).toMatchObject({
			soldFor: "34000.00",
			kept: "38500.00",
			inPortfolio: "42000.00",
			result: "3500.00",
			paidOff: 1,
			tooSoon: 1,
			unpriced: 0,
		});
		expect(sold.total.after.keptChange).toBeCloseTo(4500 / 34000, 12);
		expect(sold.total.after.portfolioChange).toBeCloseTo(8000 / 34000, 12);
	});

	it("leaves out what has no price: today's for after the sale, the baseline's for while held", async () => {
		await db.priceBars
			.where({ instrumentId: await idOf({ isin: BETAX }) })
			.delete();
		// Only this file's NIFTY days: a missing day is bridged by the nearest close, as in Holdings.
		await db.priceBars
			.where({
				instrumentId: await idOf({ slug: "nifty50" }),
				barDate: { in: ["2024-01-04", "2024-03-04", "2024-07-02"] },
			})
			.delete();
		clearSeriesCache();
		const sold = await anil.money.sold(scope());
		const [alphax, betax] = sold.scripts;
		expect(betax?.after).toMatchObject({
			worthToday: null,
			kept: null,
			result: null,
		});
		expect(alphax?.after.result).toBe("-1600.00");
		expect(sold.total.after).toMatchObject({
			soldFor: "22000.00",
			result: "-1600.00",
			unpriced: 1,
		});
		// What was paid is still known; only the comparison is not.
		expect(alphax?.held).toMatchObject({
			boughtFor: "20000.00",
			sameInBaseline: null,
			vsBaseline: null,
		});
		expect(sold.total.held).toMatchObject({
			vsBaseline: "0.00",
			ahead: 0,
			behind: 0,
			unknown: 2,
		});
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
		expect((await stranger.money.sold(scope())).total.after.result).toBe(
			"3500.00",
		);
	});
});
