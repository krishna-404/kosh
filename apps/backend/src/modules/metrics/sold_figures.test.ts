import { describe, expect, it } from "vitest";
import { movedWith } from "./services/sold_figures.metrics";

// The portfolio's daily returns: +10% on 2 Jan, everything gone on 3 Jan (a
// day its value fell to nothing), +20% on 5 Jan, −50% on 6 Jan.
const DAYS = [
	{ date: "2024-01-02", value: 0.1 },
	{ date: "2024-01-03", value: -1 },
	{ date: "2024-01-04", value: 0 },
	{ date: "2024-01-05", value: 0.2 },
	{ date: "2024-01-06", value: -0.5 },
];

describe("a sale's money in the portfolio", () => {
	it("counts only the days after the sale, so an earlier day of nothing says nothing about it", () => {
		// Sold at the close of 4 Jan: +20% then −50%.
		expect(movedWith(DAYS, 1000, "2024-01-04", "2024-01-06")).toBeCloseTo(
			600,
			9,
		);
		expect(movedWith(DAYS, 1000, "2024-01-05", "2024-01-06")).toBeCloseTo(
			500,
			9,
		);
	});
	it("has no answer when the portfolio fell to nothing inside its days", () => {
		expect(movedWith(DAYS, 1000, "2024-01-02", "2024-01-06")).toBeNull();
	});
	it("is the money itself on the day of the sale, and nothing past the returns", () => {
		expect(movedWith(DAYS, 1000, "2024-01-06", "2024-01-06")).toBe(1000);
		expect(movedWith(DAYS, 1000, "2024-01-04", "2024-01-09")).toBeNull();
	});
});
