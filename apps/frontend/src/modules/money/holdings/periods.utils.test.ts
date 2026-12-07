import type { Moves, PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { describe, expect, it } from "vitest";
import { type Column, countTurning, periodColumns, periodRows, trendOf } from "./periods.utils";

const all: Column[] = [
	{ period: "1d", from: "2026-12-04" },
	{ period: "1w", from: "2026-11-30" },
	{ period: "1m", from: "2026-11-06" },
	{ period: "3m", from: "2026-09-07" },
	{ period: "1y", from: "2025-12-05" },
	{ period: "3y", from: "2023-12-07" },
	{ period: "5y", from: "2021-12-07" },
];

describe("trendOf", () => {
	it("calls a script ahead over the long run and behind lately turning weaker", () => {
		expect(trendOf({ "1m": -0.01, "3m": -0.03, "1y": 0.1 }, all)).toBe("turning");
		// The longest period with a gap is the long run: 5 years ahead, the year behind.
		expect(trendOf({ "1m": -0.01, "3m": -0.03, "1y": -0.05, "3y": -0.02, "5y": 0.2 }, all)).toBe("turning");
	});

	it("reads the other signs too", () => {
		expect(trendOf({ "1m": -0.01, "3m": -0.03, "1y": -0.1 }, all)).toBe("behind");
		expect(trendOf({ "1m": 0.01, "3m": 0.03, "1y": -0.1 }, all)).toBe("picking");
		expect(trendOf({ "1m": 0, "3m": 0.03, "1y": 0.1 }, all)).toBe("ahead");
		expect(trendOf({ "1m": -0.01, "3m": 0.03, "1y": 0.1 }, all)).toBe("mixed");
	});

	it("leaves out the latest day and week", () => {
		expect(trendOf({ "1d": -0.05, "1w": -0.05, "1m": 0.01, "3m": 0.03, "1y": 0.1 }, all)).toBe("ahead");
	});

	it("says nothing without the gaps it needs", () => {
		expect(trendOf({ "1m": null, "3m": -0.03, "1y": 0.1 }, all)).toBe("unknown");
		expect(trendOf({ "1m": -0.01, "3m": -0.03, "1y": null, "3y": null }, all)).toBe("unknown");
		// No long period shown: the money doesn't go back past 3 months.
		expect(trendOf({ "1m": -0.01, "3m": -0.03, "1y": 0.1 }, all.slice(0, 4))).toBe("unknown");
	});
});

const period = (p: PeriodMoves["period"], from: string, versus: Record<string, number | null>): PeriodMoves => ({
	period: p,
	from,
	to: "2026-12-07",
	portfolio: { change: "0.00", move: null, versus: null },
	baseline: 0.01,
	scripts: Object.entries(versus).map(([symbol, gap]) => ({
		instrumentId: `id-${symbol}`,
		symbol,
		name: symbol,
		value: "1000.00",
		move: gap,
		versus: gap,
		since: null,
		change: null,
		sector: null,
	})),
	sectors: [],
	ahead: 0,
	behind: 0,
});

describe("periodColumns", () => {
	it("drops a longer period that starts where a shorter one does", () => {
		const periods = [
			period("1d", "2026-12-04", {}),
			period("1w", "2026-11-30", {}),
			period("1m", "2026-11-06", {}),
			period("3m", "2026-09-07", {}),
			period("1y", "2025-12-31", {}),
			period("3y", "2025-12-31", {}),
			period("5y", "2025-12-31", {}),
			period("all", "2025-12-31", {}),
		];
		expect(periodColumns(periods).map((c) => c.period)).toEqual(["1d", "1w", "1m", "3m", "1y"]);
	});
});

describe("periodRows", () => {
	const moves: Moves = {
		scope: { kind: "everything", label: "Everything", accounts: 1 },
		baseline: { slug: "nifty50", name: "NIFTY 50" },
		empty: false,
		periods: [
			period("1d", "2026-12-04", { UP: 0.01, FADE: -0.002, LOW: -0.01, BACK: 0.01 }),
			period("1w", "2026-11-30", { UP: 0.01, FADE: -0.01, LOW: -0.01, BACK: 0.01 }),
			period("1m", "2026-11-06", { UP: 0.02, FADE: -0.01, LOW: -0.02, BACK: 0.02 }),
			period("3m", "2026-09-07", { UP: 0.03, FADE: -0.04, LOW: -0.03, BACK: 0.01 }),
			period("1y", "2025-12-05", { UP: 0.1, FADE: 0.12, LOW: -0.05, BACK: -0.1 }),
			period("range", "2026-11-20", { UP: 0.5 }),
		],
	};

	it("puts the scripts turning weaker first, steady ones ahead last", () => {
		const { columns, rows } = periodRows(moves);
		expect(columns.map((c) => c.period)).toEqual(["1d", "1w", "1m", "3m", "1y"]);
		expect(rows.map((r) => [r.symbol, r.trend])).toEqual([
			["FADE", "turning"],
			["LOW", "behind"],
			["BACK", "picking"],
			["UP", "ahead"],
		]);
		expect(rows[0]?.gaps).toEqual({ "1d": -0.002, "1w": -0.01, "1m": -0.01, "3m": -0.04, "1y": 0.12 });
		expect(countTurning(rows)).toBe(1);
	});
});
