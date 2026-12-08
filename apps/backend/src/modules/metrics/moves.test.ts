import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { movesOver } from "@backend/modules/metrics/services/held_moves.metrics.service";
import {
	periodFrom,
	priceMove,
} from "@backend/modules/metrics/services/moves.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("where a period starts", () => {
	// Tuesday 31 Dec 2024 is the latest market day; Monday 30 Dec the one before.
	const market = {
		dates: [
			"2023-12-29",
			"2024-09-30",
			"2024-11-29",
			"2024-12-24",
			"2024-12-30",
			"2024-12-31",
		],
		closes: [1, 1, 1, 1, 1, 1],
	};
	const days = { latest: "2024-12-31", previous: "2024-12-30" };
	const from = (
		period: Parameters<typeof periodFrom>[0],
		start = "2020-01-01",
	) => periodFrom(period, market, days, start);

	it("rolls back from the latest market day to the last close at or before", () => {
		expect(from("1d")).toBe("2024-12-30");
		expect(from("1w")).toBe("2024-12-24");
		expect(from("1m")).toBe("2024-11-29");
		expect(from("3m")).toBe("2024-09-30");
		expect(from("1y")).toBe("2023-12-29");
	});

	it("goes no further back than the selection's first day", () => {
		expect(from("3y", "2024-01-01")).toBe("2023-12-29");
		expect(from("all", "2024-01-01")).toBe("2023-12-29");
		expect(from("1m", "2024-12-26")).toBe("2024-12-24");
	});
});

describe("a share's own move", () => {
	const series = {
		dates: ["2024-11-29", "2024-12-13", "2024-12-16", "2024-12-31"],
		closes: [200, 210, 104, 110],
	};

	it("follows the price through a bonus in between", () => {
		// A 1:1 bonus on 16 Dec: the price halves, the shares double.
		const bonus = [{ date: "2024-12-16", factor: 2 }];
		expect(priceMove(series, "2024-11-30", "2024-12-31", bonus)).toBeCloseTo(
			0.1,
		);
		// Before the bonus, nothing to put back.
		expect(priceMove(series, "2024-11-30", "2024-12-13", bonus)).toBeCloseTo(
			0.05,
		);
	});

	it("has no move without a price before the period, or when prices stopped", () => {
		expect(priceMove(series, "2024-11-01", "2024-12-31", [])).toBeNull();
		expect(priceMove(series, "2024-11-30", "2025-01-31", [])).toBeNull();
		expect(priceMove(undefined, "2024-11-30", "2024-12-31", [])).toBeNull();
	});
});

describe("a script whose prices start inside the period", () => {
	const market = {
		dates: ["2024-01-01", "2024-06-28", "2024-12-31"],
		closes: [100, 110, 121],
	};
	const script = {
		id: "late",
		symbol: "LATEV",
		name: "Late Ventures",
		sector: null,
		quantity: 10,
		// Listed in June: no close on 1 Jan.
		closes: { dates: ["2024-06-28", "2024-12-31"], closes: [50, 60] },
		factors: [],
	};

	it("is measured from its first close, and so is the baseline", () => {
		const [move] = movesOver(
			[script],
			{ from: "2024-01-01", to: "2024-12-31" },
			market,
		);
		expect(move?.since).toBe("2024-06-28");
		expect(move?.move).toBeCloseTo(0.2);
		// The baseline over the same days: 110 to 121.
		expect(move?.versus).toBeCloseTo(0.1);
	});

	it("has no since when its prices cover the whole period", () => {
		const [move] = movesOver(
			[script],
			{ from: "2024-06-28", to: "2024-12-31" },
			market,
		);
		expect(move?.since).toBeNull();
		expect(move?.versus).toBeCloseTo(0.1);
	});
});

// A small account, checked by hand.
//
//   1 Jan 2024  ₹1,00,000 in; 2 Jan buys 100 ALPHAV at ₹500 and 50 BETAV at ₹200
//   (settled on the 3rd for exactly ₹60,000), so ₹40,000 stays in cash.
//   "Today" is Wed 1 Jan 2025; the latest market day is Tue 31 Dec 2024.

const ALPHAV = "INETV1A01011";
const BETAV = "INETV2B01012";
const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI v1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,60000.000000,0.000000,40000.000000",
	"Closing Balance,,,,,,40000.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAV,${ALPHAV},2024-01-02,NSE,EQ,EQ,buy,false,100,500,V1,W1,2024-01-02T10:00:00`,
	`BETAV,${BETAV},2024-01-02,NSE,EQ,EQ,buy,false,50,200,V2,W2,2024-01-02T10:01:00`,
].join("\n");

describe("How things moved lately", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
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
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Vani" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Vani · Zerodha",
			})
		).id;
		const file = (fileName: string, text: string) => ({
			accountId,
			fileName,
			contentBase64: Buffer.from(text).toString("base64"),
		});
		await imports.apply(file("ledger.csv", LEDGER));
		await imports.apply(file("tradebook.csv", TRADEBOOK));

		await prices(await idOf({ isin: ALPHAV }), [
			["2023-12-29", 480],
			["2024-01-02", 500],
			["2024-09-30", 550],
			["2024-11-29", 580],
			["2024-12-27", 590],
			["2024-12-30", 600],
			["2024-12-31", 612],
		]);
		await prices(await idOf({ isin: BETAV }), [
			["2023-12-29", 200],
			["2024-01-02", 200],
			["2024-09-30", 205],
			["2024-11-29", 200],
			["2024-12-27", 198],
			["2024-12-30", 195],
			["2024-12-31", 190],
		]);
		await prices(await idOf({ slug: "nifty50" }), [
			["2023-12-29", 100],
			["2024-01-01", 100],
			["2024-01-02", 100],
			["2024-09-30", 110],
			["2024-11-29", 115],
			["2024-12-27", 118],
			["2024-12-30", 120],
			["2024-12-31", 121],
		]);
	});
	afterEach(() => unfix());

	it("gives each period to the latest market day, each against the baseline", async () => {
		const moves = await money.moves({
			scope: { kind: "account", id: accountId },
		});
		expect(moves.baseline).toMatchObject({ slug: "nifty50" });
		// Market days: … 29 Nov, 27 Dec, 30 Dec, 31 Dec; the account began 1 Jan 2024.
		expect(moves.periods.map((p) => [p.period, p.from, p.to])).toEqual([
			["1d", "2024-12-30", "2024-12-31"],
			["1w", "2024-11-29", "2024-12-31"],
			["1m", "2024-11-29", "2024-12-31"],
			["3m", "2024-09-30", "2024-12-31"],
			["1y", "2023-12-29", "2024-12-31"],
			["2y", "2023-12-29", "2024-12-31"],
			["3y", "2023-12-29", "2024-12-31"],
			["5y", "2023-12-29", "2024-12-31"],
			["all", "2023-12-29", "2024-12-31"],
		]);

		const day = moves.periods[0];
		if (!day) throw new Error("no day");
		// ALPHAV +₹12 × 100, BETAV −₹5 × 50; the cash did not move.
		expect(day.portfolio.change).toBe("950.00");
		// On 30 Dec: 100 × ₹600 + 50 × ₹195 + ₹40,000.
		expect(day.portfolio.move).toBeCloseTo(950 / 109750, 8);
		expect(day.baseline).toBeCloseTo(121 / 120 - 1, 8);
		expect(day.portfolio.versus).toBeCloseTo(950 / 109750 - (121 / 120 - 1), 8);

		// The weak one first.
		expect(day.scripts.map((s) => s.symbol)).toEqual(["BETAV", "ALPHAV"]);
		const [betav, alphav] = day.scripts;
		expect(betav).toMatchObject({ value: "9500.00", change: "-250.00" });
		expect(betav?.move).toBeCloseTo(190 / 195 - 1, 8);
		expect(betav?.versus).toBeCloseTo(190 / 195 - 121 / 120, 8);
		expect(alphav).toMatchObject({ value: "61200.00", change: "1200.00" });
		expect(day).toMatchObject({ ahead: 1, behind: 1 });
	});

	it("measures days picked by hand too", async () => {
		const moves = await money.moves({
			scope: { kind: "account", id: accountId },
			range: { from: "2024-10-01", to: "2024-12-28" },
		});
		const range = moves.periods.find((p) => p.period === "range");
		expect(range).toMatchObject({ from: "2024-09-30", to: "2024-12-27" });
		expect(range?.baseline).toBeCloseTo(118 / 110 - 1, 8);
	});

	it("leaves money put in out of the year's gain", async () => {
		const moves = await money.moves({
			scope: { kind: "account", id: accountId },
		});
		const year = moves.periods.find((p) => p.period === "1y");
		// ₹1,10,700 now, from nothing, with ₹1,00,000 put in.
		expect(year?.portfolio.change).toBe("10700.00");
		const alphav = year?.scripts.find((s) => s.symbol === "ALPHAV");
		expect(alphav?.move).toBeCloseTo(612 / 480 - 1, 8);
		expect(alphav?.versus).toBeCloseTo(612 / 480 - 1.21, 8);
	});

	it("is empty for an account with nothing in it", async () => {
		const portfolio = createRouterClient(portfolioRouter, {
			context: defaultContext as NonNullable<typeof defaultContext>,
		});
		const holder = (await portfolio.createPerson({ displayName: "Nobody" })).id;
		const empty = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Nothing yet",
			})
		).id;
		const moves = await money.moves({ scope: { kind: "account", id: empty } });
		expect(moves).toMatchObject({ empty: true, periods: [] });
	});
});
