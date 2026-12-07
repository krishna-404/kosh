import { describe, expect, it } from "vitest";
import type { HoldingEvent } from "./holdings.js";
import { keptSince } from "./kept.js";
import type { Payout } from "./lots.js";

const split = (date: string, factor: number, instrumentId = "A"): HoldingEvent => ({
	instrumentId,
	date,
	factor,
	counterpartId: null,
	keep: true,
	costFraction: 0,
});
const merger = (date: string, factor: number, into: string): HoldingEvent => ({
	instrumentId: "A",
	date,
	factor,
	counterpartId: into,
	keep: false,
	costFraction: 1,
});
const dividend = (date: string, perShare: number, instrumentId = "A"): Payout => ({
	instrumentId,
	date,
	perShare,
});

describe("keptSince: what sold shares would have become", () => {
	it("applies only what came after the sale", () => {
		const kept = keptSince(
			"A",
			10,
			"2024-03-01",
			[split("2024-01-15", 2), split("2024-03-01", 5), split("2024-06-10", 2)],
			[],
		);
		// The split before the sale and the one on its day are in the sale's own terms already.
		expect(kept.shares.get("A")).toBe(20);
		expect(kept.paid).toBe(0);
	});

	it("counts a dividend after the sale, not one on its day", () => {
		const kept = keptSince(
			"A",
			10,
			"2024-03-01",
			[],
			[dividend("2024-03-01", 7), dividend("2024-08-20", 4), dividend("2023-08-20", 3)],
		);
		expect(kept.paid).toBe(40);
	});

	it("pays a dividend on the shares held going into its ex-date, before a bonus that day", () => {
		const kept = keptSince(
			"A",
			10,
			"2024-03-01",
			[split("2024-09-02", 2)],
			[dividend("2024-09-02", 5), dividend("2024-12-10", 1)],
		);
		// 10 × 5 before the bonus, then 20 × 1.
		expect(kept.paid).toBe(70);
		expect(kept.shares.get("A")).toBe(20);
	});

	it("follows a merger to the company it became, and that company's dividends", () => {
		const kept = keptSince(
			"A",
			30,
			"2024-03-01",
			[merger("2024-07-01", 0.5, "B"), split("2024-10-01", 2, "B")],
			[dividend("2024-08-01", 2, "B"), dividend("2024-08-01", 9, "A")],
		);
		expect(kept.shares.has("A")).toBe(false);
		expect(kept.shares.get("B")).toBe(30);
		// 15 shares of B were paid 2 each; A had none left to be paid on.
		expect(kept.paid).toBe(30);
	});

	it("leaves other shares' events alone", () => {
		const kept = keptSince(
			"A",
			10,
			"2024-03-01",
			[split("2024-06-10", 3, "Z")],
			[dividend("2024-06-10", 1, "Z")],
		);
		expect([...kept.shares]).toEqual([["A", 10]]);
		expect(kept.paid).toBe(0);
	});
});
