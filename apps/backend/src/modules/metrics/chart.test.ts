import {
	CHART_POINTS,
	chartDates,
	chartFlows,
} from "@backend/modules/metrics/services/chart.metrics";
import type { ExternalFlow } from "@backend/modules/metrics/services/series.types.metrics";
import { describe, expect, it } from "vitest";

describe("the chart's days", () => {
	it("has a point for every day of a short window, from the close before it", () => {
		const days = chartDates(
			{ from: "2026-10-31", to: "2026-11-30" },
			"2020-01-01",
		);
		expect(days).toHaveLength(31);
		expect(days[0]).toBe("2026-10-31");
		expect(days.at(-1)).toBe("2026-11-30");
	});

	it("starts the day before the selection does when the window reaches further back", () => {
		const days = chartDates(
			{ from: "2026-01-01", to: "2026-02-10" },
			"2026-02-01",
		);
		expect(days[0]).toBe("2026-01-31");
		expect(days).toHaveLength(11);
	});

	it("is still a point a day at six months", () => {
		const days = chartDates(
			{ from: "2026-05-31", to: "2026-11-30" },
			"2020-01-01",
		);
		expect(days).toHaveLength(184);
		expect(new Set(days).size).toBe(days.length);
	});

	it("keeps a long window to a bounded number of points, first and last day included", () => {
		const days = chartDates(
			{ from: "2016-11-30", to: "2026-11-30" },
			"2016-01-01",
		);
		expect(days).toHaveLength(CHART_POINTS);
		expect(days[0]).toBe("2016-11-30");
		expect(days.at(-1)).toBe("2026-11-30");
		expect([...days].sort()).toEqual(days);
	});
});

describe("the days money went in or out", () => {
	const flow = (
		date: string,
		amount: number,
		what: ExternalFlow["what"],
	): ExternalFlow => ({ id: `${date}:${amount}:${what}`, date, amount, what });

	it("nets each day and says how many movements made it", () => {
		expect(
			chartFlows([
				flow("2026-03-02", 10_000, "deposit"),
				flow("2026-03-01", 50_000, "deposit"),
				flow("2026-03-02", 25_000, "deposit"),
				flow("2026-03-02", -5_000, "withdrawal"),
				flow("2026-03-09", -20_000.456, "withdrawal"),
			]),
		).toEqual([
			{ date: "2026-03-01", amount: 50_000, count: 1 },
			{ date: "2026-03-02", amount: 30_000, count: 3 },
			{ date: "2026-03-09", amount: -20_000.46, count: 1 },
		]);
	});

	it("leaves out F&O, dividends and other money that was not put in or taken out", () => {
		expect(
			chartFlows([
				flow("2026-03-01", 4_000, "fno"),
				flow("2026-03-01", -300, "dividend"),
				flow("2026-03-01", 100_000, "opening_balance"),
				flow("2026-03-01", 2_000, "bought"),
				flow("2026-03-01", -100, "income"),
			]),
		).toEqual([]);
	});

	it("leaves out a day that nets to nothing", () => {
		expect(
			chartFlows([
				flow("2026-03-01", 10_000, "deposit"),
				flow("2026-03-01", -10_000, "withdrawal"),
			]),
		).toEqual([]);
	});
});
