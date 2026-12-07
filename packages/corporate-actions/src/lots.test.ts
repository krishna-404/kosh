import { describe, expect, it } from "vitest";
import type { HoldingEvent } from "./holdings.js";
import type { Payout } from "./lots.js";
import { type LotTrade, saleLots } from "./lots.js";

const buy = (date: string, quantity: number, value: number, instrumentId = "A"): LotTrade => ({
	instrumentId,
	date,
	side: "buy",
	quantity,
	value,
});
const sell = (date: string, quantity: number, value: number, instrumentId = "A"): LotTrade => ({
	instrumentId,
	date,
	side: "sell",
	quantity,
	value,
});
const event = (
	date: string,
	factor: number,
	counterpartId: string | null = null,
	keep = true,
	costFraction = 0,
): HoldingEvent => ({ instrumentId: "A", date, factor, counterpartId, keep, costFraction });
const dividend = (date: string, perShare: number, instrumentId = "A"): Payout => ({
	instrumentId,
	date,
	perShare,
});

describe("saleLots: which buys each sale took", () => {
	it("takes the oldest shares first, splitting a buy where the sale ends inside it", () => {
		const [first, second] = saleLots(
			[
				buy("2024-01-01", 10, 1000),
				buy("2024-02-01", 10, 1200),
				sell("2024-03-01", 15, 2100),
				sell("2024-04-01", 5, 750),
			],
			[],
			[],
		);
		expect(first?.bought).toEqual([
			{ date: "2024-01-01", amount: 1000 },
			{ date: "2024-02-01", amount: 600 },
		]);
		expect(second?.bought).toEqual([{ date: "2024-02-01", amount: 600 }]);
		expect(second?.unmatched).toBe(0);
	});

	it("matches a sale to a buy the same day, whatever order the statement lists them in", () => {
		const [sale] = saleLots([sell("2024-01-05", 10, 1100), buy("2024-01-05", 10, 1000)], [], []);
		expect(sale?.bought).toEqual([{ date: "2024-01-05", amount: 1000 }]);
		expect(sale?.unmatched).toBe(0);
	});

	it("follows a bonus between the buy and the sale", () => {
		const [sale] = saleLots(
			[buy("2024-01-01", 10, 1000), sell("2024-06-01", 20, 1300)],
			[event("2024-03-01", 2)],
			[],
		);
		expect(sale?.bought).toEqual([{ date: "2024-01-01", amount: 1000 }]);
		expect(sale?.unmatched).toBe(0);
	});

	it("carries the dividends those shares were paid, a dividend on the sale day included", () => {
		const [part, rest] = saleLots(
			[buy("2024-01-01", 10, 1000), sell("2024-03-01", 4, 440), sell("2024-04-01", 6, 690)],
			[],
			[dividend("2024-02-01", 5), dividend("2024-04-01", 2), dividend("2024-05-01", 9)],
		);
		// 10 × ₹5 on 1 Feb: 4 of the shares took ₹20 of it.
		expect(part?.paid).toEqual([{ date: "2024-02-01", amount: 20 }]);
		// The other 6 took ₹30 of it, and ₹2 each going into 1 Apr, the day they were sold.
		expect(rest?.paid).toEqual([
			{ date: "2024-02-01", amount: 30 },
			{ date: "2024-04-01", amount: 12 },
		]);
	});

	it("follows a merger, keeping each buy's own day among the new company's", () => {
		const [sale] = saleLots(
			[
				buy("2023-12-01", 10, 2000, "B"),
				buy("2024-01-01", 30, 3000),
				sell("2024-06-01", 20, 5000, "B"),
			],
			[event("2024-03-01", 0.5, "B", false, 1)],
			[],
		);
		// B's own 10 from December first, then 10 of the 15 the merger made of A's 30.
		expect(sale?.bought).toEqual([
			{ date: "2023-12-01", amount: 2000 },
			{ date: "2024-01-01", amount: 2000 },
		]);
	});

	it("splits a buy's cost across a demerger as the cost moved", () => {
		const [demerged, parent] = saleLots(
			[buy("2024-01-01", 10, 1000), sell("2024-05-01", 10, 400, "C"), sell("2024-06-01", 10, 900)],
			[event("2024-03-01", 1, "C", true, 0.3)],
			[],
		);
		expect(demerged?.bought).toEqual([{ date: "2024-01-01", amount: 300 }]);
		expect(parent?.bought).toEqual([{ date: "2024-01-01", amount: 700 }]);
	});

	it("says how many shares sold no buy accounts for", () => {
		const [sale] = saleLots([buy("2024-01-01", 3, 300), sell("2024-02-01", 5, 600)], [], []);
		expect(sale?.bought).toEqual([{ date: "2024-01-01", amount: 300 }]);
		expect(sale?.unmatched).toBe(2);
	});
});
