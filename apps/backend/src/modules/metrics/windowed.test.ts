import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { xirr } from "@connected-repo/finance-math/xirr";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Holdings, Sold and a script's page over the header's window, on trades
// small enough to check by hand. "Today" is 31 Dec 2019; 1Y starts from the
// close on 31 Dec 2018.
//
//   DELTAW  20 bought 1 Feb 2018 at ₹50; ₹60 on 31 Dec 2018; all sold 1 Feb 2019 at ₹70.
//   GAMMAW  10 bought 1 Mar 2018 at ₹500; all sold 3 Sep 2018 at ₹600 — before the year.
//   ALPHAW  100 bought 1 Jun 2018 at ₹100; ₹120 on 31 Dec 2018; 40 sold 1 Jul 2019
//           at ₹150; ₹155 on 24 Dec, ₹160 today.
//   BETAW   10 bought 1 Apr 2019 at ₹1,000 — inside the year; ₹1,080 on 24 Dec, ₹1,100 today.
//   NIFTY   150 (1 Feb 2018), 155, 160 (1 Jun), 170, 200 (31 Dec 2018), 205, 210 (1 Apr),
//           220 (1 Jul), 236 (24 Dec), 240 (31 Dec 2019).
//
// Over the year, ALPHAW's 100 shares at ₹120 (₹12,000) count as put in on
// 31 Dec 2018, the ₹6,000 sale as taken out on 1 Jul, 60 × ₹160 = ₹9,600 as taken
// out today. The same money in NIFTY: 12,000 ÷ 200 = 60 units, less 6,000 ÷ 220 =
// 27.27, leaves 32.73 × 240 = ₹7,854.55 — ₹1,745.45 behind ALPHAW.

// Shares no other test file uses (see the backend AGENTS.md).
const ALPHAW = "INETW1A01011";
const BETAW = "INETW2B01012";
const GAMMAW = "INETW3C01013";
const DELTAW = "INETW4D01014";
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`DELTAW,${DELTAW},2018-02-01,NSE,EQ,EQ,buy,false,20,50,W1,V1,2018-02-01T10:00:00`,
	`GAMMAW,${GAMMAW},2018-03-01,NSE,EQ,EQ,buy,false,10,500,W2,V2,2018-03-01T10:00:00`,
	`ALPHAW,${ALPHAW},2018-06-01,NSE,EQ,EQ,buy,false,100,100,W3,V3,2018-06-01T10:00:00`,
	`GAMMAW,${GAMMAW},2018-09-03,NSE,EQ,EQ,sell,false,10,600,W4,V4,2018-09-03T10:00:00`,
	`DELTAW,${DELTAW},2019-02-01,NSE,EQ,EQ,sell,false,20,70,W5,V5,2019-02-01T10:00:00`,
	`BETAW,${BETAW},2019-04-01,NSE,EQ,EQ,buy,false,10,1000,W6,V6,2019-04-01T10:00:00`,
	`ALPHAW,${ALPHAW},2019-07-01,NSE,EQ,EQ,sell,false,40,150,W7,V7,2019-07-01T10:00:00`,
].join("\n");

/**
 * The figures before Holdings followed the header, as the old code gave them
 * on this history (every trade since the first buy). "All" must give these.
 */
const BEFORE = {
	BETAW: {
		value: "11000.00",
		invested: "10000.00",
		gain: "1000.00",
		xirr: 0.13537647346225762,
		benchmarkXirr: 0.1946812457967685,
		benchmarkValue: "11428.57",
		effect: "-428.57",
		sold: false,
	},
	ALPHAW: {
		value: "9600.00",
		invested: "10000.00",
		gain: "5600.00",
		xirr: 0.3798762306309701,
		benchmarkXirr: 0.30928352374179363,
		benchmarkValue: "8454.55",
		effect: "1145.45",
		sold: false,
	},
	DELTAW: {
		value: "0.00",
		invested: "1000.00",
		gain: "400.00",
		xirr: 0.39999999999999986,
		benchmarkXirr: -0.9799241345302617,
		benchmarkValue: "-39.02",
		effect: "39.02",
		sold: true,
	},
	GAMMAW: {
		value: "0.00",
		invested: "5000.00",
		gain: "1000.00",
		xirr: 0.43015316885399846,
		benchmarkXirr: -0.6686296490055137,
		benchmarkValue: "-728.65",
		effect: "728.65",
		sold: true,
	},
};

const solved = (flows: [string, number][]) => {
	const result = xirr(flows.map(([date, amount]) => ({ date, amount })));
	if (result.status !== "converged") throw new Error(result.status);
	return result.rate;
};

describe("Holdings, Sold and a script over the header's window", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let accountId: string;
	const scope = () => ({ kind: "account" as const, id: accountId });
	const bySymbol = (holdings: Holding[]) =>
		new Map(holdings.map((h) => [h.symbol, h]));
	const prices = async (
		where: { isin: string } | { slug: string },
		points: [string, number][],
	) => {
		const { id } = await db.instruments.where(where).select("id").take();
		await db.priceBars.createMany(
			points.map(([barDate, close]) => ({
				instrumentId: id,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
	};

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2019-12-31");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Wasim" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Wasim · Zerodha",
			})
		).id;
		await imports.apply({
			accountId,
			fileName: "tradebook.csv",
			contentBase64: Buffer.from(TRADEBOOK).toString("base64"),
		});
		await prices({ isin: ALPHAW }, [
			["2018-06-01", 100],
			["2018-12-31", 120],
			["2019-07-01", 150],
			["2019-12-24", 155],
			["2019-12-31", 160],
		]);
		await prices({ isin: BETAW }, [
			["2019-04-01", 1000],
			["2019-12-24", 1080],
			["2019-12-31", 1100],
		]);
		await prices({ isin: GAMMAW }, [
			["2018-03-01", 500],
			["2018-09-03", 600],
			["2019-12-31", 650],
		]);
		await prices({ isin: DELTAW }, [
			["2018-02-01", 50],
			["2018-12-31", 60],
			["2019-02-01", 70],
			["2019-12-31", 80],
		]);
		// Days no other test prices NIFTY on: two tests adding the same day's price wait on each other.
		await prices({ slug: "nifty50" }, [
			["2018-02-01", 150],
			["2018-03-01", 155],
			["2018-06-01", 160],
			["2018-09-03", 170],
			["2018-12-31", 200],
			["2019-02-01", 205],
			["2019-04-01", 210],
			["2019-07-01", 220],
			["2019-12-24", 236],
			["2019-12-31", 240],
		]);
		clearSeriesCache();
	});
	afterEach(() => unfix());

	it("gives exactly what it always did over the whole history", async () => {
		const all = await money.holdings({
			scope: scope(),
			includeSold: true,
			period: "all",
		});
		expect(all.window).toEqual({
			since: "2018-01-31",
			to: "2019-12-31",
			days: 699,
			whole: true,
			yearly: true,
		});
		const rows = bySymbol(all.holdings);
		expect([...rows.keys()].sort()).toEqual(Object.keys(BEFORE).sort());
		for (const [symbol, before] of Object.entries(BEFORE)) {
			const row = rows.get(symbol);
			expect(row).toMatchObject(before);
			// Beside the yearly rate, the plain change since the first buy: what it made over what went in.
			const change = Number(before.gain) / Number(before.invested);
			expect(row?.change).toBeCloseTo(change, 12);
			// The same money in the baseline, on the same buys and sells: short of the script by the gap in rupees
			// (to the paisa it is rounded to).
			expect(row?.benchmarkChange).toBeCloseTo(
				change - Number(before.effect) / Number(before.invested),
				5,
			);
		}
		// Each from its first buy.
		expect(rows.get("ALPHAW")?.since).toBe("2018-06-01");
		expect(rows.get("GAMMAW")?.since).toBe("2018-03-01");
		expect([all.ahead, all.behind]).toEqual([1, 1]);
	});

	it("works each script's return over the last year from its value a year ago", async () => {
		const year = await money.holdings({
			scope: scope(),
			includeSold: true,
			period: "1y",
		});
		expect(year.window).toMatchObject({
			since: "2018-12-31",
			to: "2019-12-31",
			whole: false,
			yearly: true,
		});
		// GAMMAW was sold before the year began; DELTAW was held when it began.
		const rows = bySymbol(year.holdings);
		expect([...rows.keys()].sort()).toEqual(["ALPHAW", "BETAW", "DELTAW"]);

		const alphaw = rows.get("ALPHAW");
		expect(alphaw).toMatchObject({
			value: "9600.00",
			since: "2018-12-31",
			invested: "12000.00",
			gain: "3600.00",
			benchmarkValue: "7854.55",
			effect: "1745.45",
		});
		expect(alphaw?.xirr).toBeCloseTo(
			solved([
				["2018-12-31", -12000],
				["2019-07-01", 6000],
				["2019-12-31", 9600],
			]),
			10,
		);
		const units = 12000 / 200 - 6000 / 220;
		expect(alphaw?.benchmarkXirr).toBeCloseTo(
			solved([
				["2018-12-31", -12000],
				["2019-07-01", 6000],
				["2019-12-31", units * 240],
			]),
			10,
		);

		// Held when the year began and sold in it: ₹1,200 in, ₹1,400 out.
		expect(rows.get("DELTAW")).toMatchObject({
			sold: true,
			since: "2018-12-31",
			invested: "1200.00",
			gain: "200.00",
		});
		expect(rows.get("DELTAW")?.xirr).toBeCloseTo(
			solved([
				["2018-12-31", -1200],
				["2019-02-01", 1400],
				["2019-12-31", 0],
			]),
			10,
		);

		// Without the sold ones: only what is held now.
		const held = await money.holdings({ scope: scope(), period: "1y" });
		expect(held.holdings.map((h) => h.symbol).sort()).toEqual([
			"ALPHAW",
			"BETAW",
		]);
	});

	it("starts a script bought inside the window at its first buy", async () => {
		const [year, all] = await Promise.all(
			(["1y", "all"] as const).map((period) =>
				money.holdings({ scope: scope(), period }),
			),
		);
		const inYear = bySymbol(year?.holdings ?? []).get("BETAW");
		expect(inYear).toMatchObject({
			since: "2019-04-01",
			invested: "10000.00",
			gain: "1000.00",
			benchmarkValue: "11428.57",
			effect: "-428.57",
		});
		// Nothing before its buy to count: the same as over the whole history.
		const always = bySymbol(all?.holdings ?? []).get("BETAW");
		expect(inYear?.xirr).toBe(always?.xirr);
		expect(inYear?.benchmarkXirr).toBe(always?.benchmarkXirr);
		expect(inYear?.xirr).toBeCloseTo(
			solved([
				["2019-04-01", -10000],
				["2019-12-31", 11000],
			]),
			10,
		);
	});

	it("gives the plain change, not a yearly rate, over a week", async () => {
		const week = await money.holdings({ scope: scope(), period: "1w" });
		expect(week.window).toMatchObject({
			since: "2019-12-24",
			days: 7,
			yearly: false,
		});
		const alphaw = bySymbol(week.holdings).get("ALPHAW");
		// 60 at ₹155 (₹9,300) became ₹9,600; the same ₹9,300 in NIFTY, 236 → 240.
		const sameMoney = (9300 / 236) * 240;
		expect(alphaw).toMatchObject({
			xirr: null,
			benchmarkXirr: null,
			invested: "9300.00",
			gain: "300.00",
			benchmarkValue: sameMoney.toFixed(2),
			effect: (9600 - sameMoney).toFixed(2),
		});
		expect(alphaw?.change).toBeCloseTo(300 / 9300, 12);
		expect(alphaw?.benchmarkChange).toBeCloseTo(4 / 236, 12);
	});

	it("ends days picked in the past at that day's value", async () => {
		const picked = await money.holdings({
			scope: scope(),
			period: "all",
			range: { from: "2019-01-01", to: "2019-07-01" },
		});
		expect(picked.window).toMatchObject({
			since: "2018-12-31",
			to: "2019-07-01",
		});
		const alphaw = bySymbol(picked.holdings).get("ALPHAW");
		// ₹12,000 in; ₹6,000 sold and 60 at ₹150 (₹9,000) out on 1 Jul.
		expect(alphaw).toMatchObject({
			value: "9600.00",
			gain: "3000.00",
			benchmarkValue: "7200.00",
			effect: "1800.00",
		});
	});

	it("lists only the sales made in the window", async () => {
		const all = await money.sold({ scope: scope(), period: "all" });
		expect(all.scripts.map((s) => s.symbol)).toEqual([
			"ALPHAW",
			"DELTAW",
			"GAMMAW",
		]);
		expect(all.total.soldFor).toBe("13400.00");
		expect(all.window.whole).toBe(true);

		const year = await money.sold({ scope: scope(), period: "1y" });
		expect(year.window).toEqual({
			since: "2018-12-31",
			to: "2019-12-31",
			whole: false,
		});
		expect(year.scripts.map((s) => s.symbol)).toEqual(["ALPHAW", "DELTAW"]);
		// Each is judged exactly as before; the totals cover the two listed.
		for (const script of year.scripts)
			expect(script).toEqual(
				all.scripts.find((s) => s.symbol === script.symbol),
			);
		expect(year.total.soldFor).toBe("7400.00");
		expect(year.total.held.soldFor).toBe("7400.00");

		// A month with no sales says so, with its own dates.
		const month = await money.sold({ scope: scope(), period: "1m" });
		expect(month.scripts).toEqual([]);
		expect(month.total.soldFor).toBe("0.00");
		expect(month.window.since).toBe("2019-11-30");
	});

	it("gives a script's page its figures and price over the window", async () => {
		const { id } = await db.instruments
			.where({ isin: ALPHAW })
			.select("id")
			.take();
		const all = await money.script({
			scope: scope(),
			instrumentId: id,
			period: "all",
		});
		expect(all.holding).toMatchObject(BEFORE.ALPHAW);
		expect(all.chart.dates[0]).toBe("2018-06-01");

		const year = await money.script({
			scope: scope(),
			instrumentId: id,
			period: "1y",
		});
		expect(year.window.since).toBe("2018-12-31");
		expect(year.holding).toMatchObject({
			gain: "3600.00",
			effect: "1745.45",
		});
		expect(year.chart.dates).toEqual([
			"2018-12-31",
			"2019-07-01",
			"2019-12-24",
			"2019-12-31",
		]);
		// The whole story stays: the buy before the year is still there.
		expect(year.history.filter((e) => e.kind === "trade")).toHaveLength(2);
	});
});
