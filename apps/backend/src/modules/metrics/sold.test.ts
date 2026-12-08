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

// What selling did, on sales small enough to check by hand.
// "Today" is 1 Jan 2025. All three shares are bought on 4 Jan 2024; NIFTY is
// 100 that day, 110 on 4 Mar, 115 on 2 Jul and 126.5 on 30 Dec.
//
// While held (the same money in NIFTY, out on the sale day):
//   BETAX   50 for ₹10,000; ₹3 a share going into 4 Mar (₹150, the seller's); sold
//           4 Mar for ₹12,000. NIFTY: 100 units less ₹150 out at 110 → 98.64 × 110
//           = ₹10,850. Ahead ₹1,150 (21.5% against 10%).
//   ALPHAX  40 of 100 (₹20,000 of ₹50,000) sold 2 Jul for ₹22,000. NIFTY: 200 units
//           × 115 = ₹23,000. Behind ₹1,000 (10% against 15%).
//
// Had they been kept, to today: the shares kept, against the money from the
// sale in the rest of the portfolio (its time-weighted return) and in NIFTY.
//   Kept       BETAX: a 1:1 bonus makes 100 at ₹100 = ₹10,000, + ₹5 a share on
//              1 Aug (₹500) = ₹10,500. ALPHAX: 40 × ₹700 = ₹28,000.
//   Portfolio  After 4 Mar it holds 100 ALPHAX at ₹500 and 10 GAMMAX at ₹1,000
//              (₹60,000), then 5 more GAMMAX on 5 Mar (₹65,000). On 2 Jul ALPHAX is
//              ₹550, 40 are sold (₹22,000 out) and 10 GAMMAX bought (₹10,000 in):
//              60 × 550 + 25 × 1,000 = ₹58,000, a day of (58,000 + 22,000) ÷
//              (65,000 + 10,000) = 80/75. On 31 Dec it is 60 × 700 + 25 × 960 =
//              ₹66,000: 66/58. From 4 Mar 80/75 × 66/58, so BETAX's ₹12,000 →
//              ₹14,565.52; from 2 Jul 66/58, so ALPHAX's ₹22,000 → ₹25,034.48.
//   NIFTY      BETAX ₹12,000 × 126.5 / 110 = ₹13,800; ALPHAX ₹22,000 × 126.5 /
//              115 = ₹24,200.
// Selling BETAX was right (kept, ₹4,065.52 behind the portfolio); selling ALPHAX
// was not (kept, ₹2,965.52 ahead of it).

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
	`GAMMAX,${GAMMAX},2024-03-05,NSE,EQ,EQ,buy,false,5,1000,T6,O6,2024-03-05T10:00:00`,
	`GAMMAX,${GAMMAX},2024-07-02,NSE,EQ,EQ,buy,false,10,1000,T7,O7,2024-07-02T11:00:00`,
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
			["2024-12-30", 126.5],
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
		const sold = await anil.money.sold({ ...scope(), period: "all" });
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

	it("says which sales made money and which lost it", async () => {
		const sold = await anil.money.sold({ ...scope(), period: "all" });
		const [alphax, betax] = sold.scripts;
		// BETAX: ₹12,000 and ₹150 of dividends on ₹10,000 paid; ALPHAX: ₹22,000 on ₹20,000.
		expect(betax?.held?.gain).toBe("2150.00");
		expect(alphax?.held?.gain).toBe("2000.00");
		expect(sold.total.exits).toEqual({
			profit: { count: 2, amount: "4150.00" },
			loss: { count: 0, amount: "0.00" },
			unknown: 0,
		});
		expect(betax).toMatchObject({
			sales: 1,
			firstSold: "2024-03-04",
			quantity: "50",
			soldFrom: [{ accountId: account, label: "Anil · Zerodha" }],
		});
	});

	it("sets the shares, had they been kept, against the portfolio and NIFTY", async () => {
		const sold = await anil.money.sold({ ...scope(), period: "all" });
		const [alphax, betax] = sold.scripts;
		expect(betax?.ifKept).toMatchObject({
			kept: "10500.00",
			inPortfolio: "14565.52",
			inBaseline: "13800.00",
			vsPortfolio: "-4065.52",
			vsBaseline: "-3300.00",
		});
		expect(betax?.ifKept.keptChange).toBeCloseTo(-0.125, 12);
		expect(betax?.ifKept.portfolioChange).toBeCloseTo(
			(80 / 75) * (66 / 58) - 1,
			12,
		);
		expect(betax?.ifKept.baselineChange).toBeCloseTo(0.15, 12);
		// Kept −12.5% against the portfolio's +21.4%: 33.9 pts behind, so selling was right.
		expect(betax?.ifKept.gap).toBe(-0.339);
		expect(alphax?.ifKept).toMatchObject({
			kept: "28000.00",
			inPortfolio: "25034.48",
			inBaseline: "24200.00",
			vsPortfolio: "2965.52",
			vsBaseline: "3800.00",
			// Kept +27.3% against the portfolio's +13.8%: better kept, by 13.5 pts.
			gap: 0.135,
		});
		expect(sold.total.ifKept).toMatchObject({
			soldFor: "34000.00",
			kept: "38500.00",
			inPortfolio: "39600.00",
			vsPortfolio: "-1100.00",
			// +13.2% kept against +16.5% in the portfolio.
			gap: -0.032,
			inBaseline: "38000.00",
			vsBaseline: "500.00",
			right: 1,
			wrong: 1,
			unknown: 0,
			today: "2025-01-01",
		});
	});

	it("leaves out of the comparison what the baseline has no price for", async () => {
		await db.priceBars
			.where({ instrumentId: await idOf({ isin: BETAX }) })
			.delete();
		// Only this file's NIFTY days: a missing day is bridged by the nearest close, as in Holdings.
		await db.priceBars
			.where({
				instrumentId: await idOf({ slug: "nifty50" }),
				barDate: {
					in: ["2024-01-04", "2024-03-04", "2024-07-02", "2024-12-30"],
				},
			})
			.delete();
		clearSeriesCache();
		const sold = await anil.money.sold({ ...scope(), period: "all" });
		const [alphax] = sold.scripts;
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
		// The profit is still known: it needs no price.
		expect(sold.total.exits.profit.count).toBe(2);
		// BETAX has no price today, so kept it has no figure; NIFTY has none either.
		expect(sold.scripts[1]?.ifKept).toMatchObject({
			kept: null,
			vsPortfolio: null,
			gap: null,
			inBaseline: null,
		});
		expect(sold.total.ifKept).toMatchObject({
			right: 0,
			wrong: 1,
			unknown: 1,
			inBaseline: null,
		});
	});

	it("answers only for accounts the caller can see", async () => {
		const session = await createUserAndLogin();
		await db.users
			.where({ id: session.user.id })
			.update({ emailVerified: true });
		const stranger = as(session);
		await expect(
			stranger.money.sold({ ...scope(), period: "all" }),
		).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
		expect((await stranger.money.sold({ period: "all" })).scripts).toEqual([]);

		await anil.access.grant({
			target: { accountId: account },
			email: stranger.email,
			level: "view",
		});
		expect(
			(await stranger.money.sold({ ...scope(), period: "all" })).total.exits
				.profit.amount,
		).toBe("4150.00");
	});
});
