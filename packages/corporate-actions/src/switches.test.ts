import { describe, expect, it } from "vitest";
import type { LotTrade } from "./lots.js";
import { switchesOf } from "./switches.js";

const trade = (
	date: string,
	side: "buy" | "sell",
	instrumentId: string,
	quantity: number,
	value: number,
): LotTrade => ({
	instrumentId,
	date,
	side,
	quantity,
	value,
});

describe("switchesOf: where each sale's money went", () => {
	it("puts a sale's money into the next buys, splitting the buy where the money runs out", () => {
		const [sale] = switchesOf([
			trade("2024-01-01", "buy", "A", 10, 1000),
			trade("2024-02-01", "sell", "A", 10, 1500),
			trade("2024-02-05", "buy", "B", 4, 400),
			trade("2024-03-01", "buy", "C", 20, 2000),
		]);
		expect(sale?.into).toEqual([
			{ instrumentId: "B", date: "2024-02-05", amount: 400, quantity: 4 },
			{ instrumentId: "C", date: "2024-03-01", amount: 1100, quantity: 11 },
		]);
		expect(sale?.idle).toBe(0);
	});

	it("spends the oldest sale's money first, and counts a buy on the day of a sale as made with it", () => {
		const [first, second] = switchesOf([
			trade("2024-03-01", "buy", "C", 10, 1000),
			trade("2024-03-01", "sell", "B", 5, 700),
			trade("2024-02-01", "sell", "A", 5, 500),
		]);
		expect(first?.sale.instrumentId).toBe("A");
		expect(first?.into).toEqual([
			{ instrumentId: "C", date: "2024-03-01", amount: 500, quantity: 5 },
		]);
		expect(second?.into).toEqual([
			{ instrumentId: "C", date: "2024-03-01", amount: 500, quantity: 5 },
		]);
		expect(second?.idle).toBe(200);
	});

	it("leaves what no buy used as not put back, and ignores buys made before the sale", () => {
		const [sale] = switchesOf([
			trade("2024-01-01", "buy", "B", 1, 100),
			trade("2024-02-01", "sell", "A", 5, 900),
		]);
		expect(sale?.into).toEqual([]);
		expect(sale?.idle).toBe(900);
	});
});
