import { describe, expect, it } from "vitest";
import { growthOnDates, monthlyReturns, recoveryAfter, underwaterOnDates } from "./path.js";
import type { DailyReturn } from "./twr.js";

const days: DailyReturn[] = [
	{ date: "2026-01-05", value: 0.1 }, // 110
	{ date: "2026-01-20", value: -0.2 }, // 88  — 20% below 110
	{ date: "2026-02-03", value: 0.1 }, // 96.8
	{ date: "2026-02-17", value: 0.25 }, // 121 — back above 110
	{ date: "2026-03-02", value: -0.1 }, // 108.9 — 10% below 121
];

describe("monthlyReturns", () => {
	it("links each month's days", () => {
		const months = monthlyReturns(days);
		expect(months.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
		expect(months[0]?.value).toBeCloseTo(1.1 * 0.8 - 1, 12);
		expect(months[1]?.value).toBeCloseTo(1.1 * 1.25 - 1, 12);
		expect(months[2]?.value).toBeCloseTo(-0.1, 12);
	});
	it("is empty with no days", () => expect(monthlyReturns([])).toEqual([]));
});

describe("growthOnDates", () => {
	it("is what ₹100 became by each date", () => {
		const out = growthOnDates(days, ["2026-01-01", "2026-01-31", "2026-03-31"]);
		expect(out[0]).toBe(100);
		expect(out[1]).toBeCloseTo(88, 9);
		expect(out[2]).toBeCloseTo(108.9, 9);
	});
});

describe("underwaterOnDates", () => {
	it("keeps the deepest point between sample dates", () => {
		// One sample for all of January and February: the −20% must still show.
		const out = underwaterOnDates(days, ["2026-02-28", "2026-03-31"]);
		expect(out[0]).toBeCloseTo(-0.2, 12);
		expect(out[1]).toBeCloseTo(108.9 / 121 - 1, 12);
	});
	it("carries the level over a date with no days in it", () => {
		const out = underwaterOnDates(days, ["2026-01-25", "2026-01-30"]);
		expect(out[1]).toBeCloseTo(-0.2, 12);
	});
});

describe("recoveryAfter", () => {
	it("finds the day the old high was made good, and where it stands now", () => {
		const r = recoveryAfter(days, "2026-01-20");
		expect(r.recovered).toBe("2026-02-17");
		expect(r.belowNow).toBeCloseTo(1 - 108.9 / 121, 12);
	});
	it("says not yet while it is still below", () => {
		expect(recoveryAfter(days.slice(0, 3), "2026-01-20").recovered).toBeNull();
	});
});
