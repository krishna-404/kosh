import { describe, expect, it } from "vitest";
import { dateIndex, groupPins, pointOf, rangeFromPixels } from "./line-chart-geometry";

describe("dateIndex", () => {
	const daily = ["2026-11-01", "2026-11-02", "2026-11-03"];
	const sampled = ["2026-01-01", "2026-01-11", "2026-01-21"];

	it("finds a day the chart has", () => {
		expect(dateIndex("2026-11-02", daily)).toBe(1);
		expect(dateIndex("2026-11-01", daily)).toBe(0);
	});

	it("places a day between two sampled points by the days in between", () => {
		expect(dateIndex("2026-01-04", sampled)).toBeCloseTo(0.3, 9);
		expect(dateIndex("2026-01-16", sampled)).toBeCloseTo(1.5, 9);
	});

	it("has no place for a day outside the chart", () => {
		expect(dateIndex("2025-12-31", sampled)).toBeNull();
		expect(dateIndex("2026-01-22", sampled)).toBeNull();
		expect(dateIndex("2026-01-01", [])).toBeNull();
	});

	it("reads a day at the first point on or after it", () => {
		expect(pointOf("2026-01-04", sampled)).toBe(1);
		expect(pointOf("2026-01-11", sampled)).toBe(1);
		expect(pointOf("2026-01-12", sampled)).toBe(2);
		expect(pointOf("2026-01-01", sampled)).toBe(0);
	});
});

describe("groupPins", () => {
	const at = (...xs: number[]) => xs.map((x, i) => ({ x, id: i }));
	const shape = (groups: ReturnType<typeof groupPins<{ x: number; id: number }>>) =>
		groups.map((g) => g.members.map((m) => m.id));

	it("keeps pins apart when there is room", () => {
		expect(shape(groupPins(at(0, 30, 60), 16))).toEqual([[0], [1], [2]]);
	});

	it("joins pins too close to draw apart, drawn at their middle", () => {
		const groups = groupPins(at(10, 14, 18, 100), 16);
		expect(shape(groups)).toEqual([[0, 1, 2], [3]]);
		expect(groups[0]?.x).toBeCloseTo(14, 9);
	});

	it("joins again when a joined group lands too close to the next", () => {
		// 0 and 17 are 17 apart, 17 and 18 only 1: those two join at 17.5,
		// which leaves 0 more than 16 away — three pins, two groups.
		expect(shape(groupPins(at(0, 17, 18), 16))).toEqual([[0], [1, 2]]);
		// Here the joined pair lands within reach of the first, so all three join.
		const groups = groupPins(at(0, 12, 13), 16);
		expect(shape(groups)).toEqual([[0, 1, 2]]);
		// Every group ends at least the gap from the next.
		const many = groupPins(at(0, 5, 9, 20, 26, 33, 40, 70, 72), 16);
		for (let i = 1; i < many.length; i++)
			expect((many[i]?.x ?? 0) - (many[i - 1]?.x ?? 0)).toBeGreaterThanOrEqual(16);
	});

	it("takes pins in any order and keeps each group oldest first", () => {
		expect(shape(groupPins(at(40, 0, 42), 16))).toEqual([[1], [0, 2]]);
		expect(groupPins([], 16)).toEqual([]);
	});
});

describe("rangeFromPixels", () => {
	// 101 points across 500 px: 5 px a point.
	it("turns a drag into the first and last point it covers, either way", () => {
		expect(rangeFromPixels(100, 250, 500, 100)).toEqual({ from: 20, to: 50 });
		expect(rangeFromPixels(250, 100, 500, 100)).toEqual({ from: 20, to: 50 });
	});

	it("treats a tiny drag as a click", () => {
		expect(rangeFromPixels(100, 103, 500, 100)).toBeNull();
		// Far enough in px, but still one point when the points are wide apart.
		expect(rangeFromPixels(100, 110, 500, 10)).toBeNull();
	});

	it("stops at the plot's edges", () => {
		expect(rangeFromPixels(-40, 900, 500, 100)).toEqual({ from: 0, to: 100 });
	});

	it("has no range on a chart of one point", () => {
		expect(rangeFromPixels(0, 400, 500, 0)).toBeNull();
	});
});
