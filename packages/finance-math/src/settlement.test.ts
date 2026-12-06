import { describe, expect, it } from "vitest";
import { matchSettlements } from "./settlement.js";

const trades = [
	{ date: "2024-01-02", signed: 50_000 },
	{ date: "2024-01-03", signed: -20_000 },
	{ date: "2024-01-05", signed: 30_000 },
];

describe("which bill paid for a trade", () => {
	it("reads a ledger that bills on the settlement day (as Zerodha's does)", () => {
		const bills = new Map([
			["2024-01-03", -50_050],
			["2024-01-04", 19_975],
			["2024-01-08", -30_030],
		]);
		const m = matchSettlements(trades, bills);
		expect(m.dating).toBe("after");
		expect(m.settledOn).toEqual(["2024-01-03", "2024-01-04", "2024-01-08"]);
		expect([...m.costs.values()].map((c) => Math.round(c))).toEqual([50, 25, 30]);
	});

	it("reads a ledger that bills on the trade day itself (as Dhan's does)", () => {
		const bills = new Map([
			["2024-01-02", -50_050],
			["2024-01-03", 19_975],
			["2024-01-05", -30_030],
		]);
		const m = matchSettlements(trades, bills);
		expect(m.dating).toBe("same_day");
		expect(m.settledOn).toEqual(["2024-01-02", "2024-01-03", "2024-01-05"]);
		// Only the charges are left: ₹105 on ₹1,00,000 traded, not the next day's bill.
		expect([...m.costs.values()].reduce((s, c) => s + c, 0)).toBeCloseTo(105, 6);
	});

	it("leaves a trade unpaired when no bill comes within a week", () => {
		const m = matchSettlements([{ date: "2024-01-02", signed: 1_000 }], new Map([["2024-02-01", -1_010]]));
		expect(m.settledOn).toEqual([null]);
		expect(m.costs.size).toBe(0);
	});
});
