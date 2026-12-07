import type { Moves, PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";

/**
 * Holdings' Periods view: every script held, its gap to the baseline over
 * each period side by side, and which ones are turning weaker. Nothing here
 * works out a figure: the gaps are the server's (`money.moves`); this only
 * lays them out, reads their signs and orders the rows.
 */

/** The periods shown, shortest first. "All" is left out: it starts on a different day for every selection. */
const PERIOD_COLUMNS = ["1d", "1w", "1m", "3m", "1y", "3y", "5y"] as const;
export type PeriodColumn = (typeof PERIOD_COLUMNS)[number];

const LONG: readonly PeriodColumn[] = ["1y", "3y", "5y"];

export interface Column {
	period: PeriodColumn;
	/** The close compared with. */
	from: string;
}

/**
 * How a script is going, read from the signs of its gaps alone (the size of
 * a gap over a month and over five years can't be compared):
 * - `turning` — ahead over the long run, behind over both the last 3 months and the last month;
 * - `behind` — behind over the long run and over both short ones;
 * - `picking` — behind over the long run, ahead over both short ones;
 * - `ahead` — ahead over the long run and over both short ones;
 * - `mixed` — the last month and the last 3 months disagree;
 * - `unknown` — a gap the rule needs is missing.
 * The long run is the longest of 1Y, 3Y and 5Y with a gap. The last day and
 * week are left out of it: a few days swing too much to say where a share is going.
 */
export type Trend = "turning" | "behind" | "mixed" | "unknown" | "picking" | "ahead";

/** The order rows come in: turning weaker first, steady ahead last. */
const TREND_ORDER: Record<Trend, number> = { turning: 0, behind: 1, mixed: 2, unknown: 3, picking: 4, ahead: 5 };

export type Gaps = Partial<Record<PeriodColumn, number | null>>;

export interface PeriodRow {
	instrumentId: string;
	symbol: string;
	name: string;
	/** The sector it is in; null when none is known. */
	sector: string | null;
	/** Held now, at the latest price. */
	value: string;
	/** Points ahead of (above zero) or behind the baseline, per period shown. */
	gaps: Gaps;
	trend: Trend;
}

/**
 * The columns to show, shortest first. A longer period that starts on the
 * same day as a shorter one — the money doesn't go back that far — would
 * only repeat it, so it is left out.
 */
export const periodColumns = (periods: readonly PeriodMoves[]): Column[] => {
	const columns: Column[] = [];
	for (const period of PERIOD_COLUMNS) {
		const found = periods.find((p) => p.period === period);
		if (!found || columns.at(-1)?.from === found.from) continue;
		columns.push({ period, from: found.from });
	}
	return columns;
};

/** A script's trend from its gaps over the columns shown (see `Trend`). */
export const trendOf = (gaps: Gaps, columns: readonly Column[]): Trend => {
	const shown = new Set(columns.map((c) => c.period));
	const month = shown.has("1m") ? gaps["1m"] : undefined;
	const quarter = shown.has("3m") ? gaps["3m"] : undefined;
	const long = [...LONG]
		.reverse()
		.filter((p) => shown.has(p))
		.map((p) => gaps[p])
		.find((gap): gap is number => gap !== null && gap !== undefined);
	if (month === undefined || month === null || quarter === undefined || quarter === null || long === undefined)
		return "unknown";
	const shortBehind = month < 0 && quarter < 0;
	const shortAhead = month >= 0 && quarter >= 0;
	if (long >= 0) return shortBehind ? "turning" : shortAhead ? "ahead" : "mixed";
	return shortAhead ? "picking" : shortBehind ? "behind" : "mixed";
};

/** One row per script held, with its gap over each column, turning weaker first. */
export const periodRows = (moves: Moves): { columns: Column[]; rows: PeriodRow[] } => {
	const columns = periodColumns(moves.periods);
	const rows = new Map<string, PeriodRow>();
	for (const column of columns) {
		const period = moves.periods.find((p) => p.period === column.period);
		for (const script of period?.scripts ?? []) {
			const row = rows.get(script.instrumentId) ?? {
				instrumentId: script.instrumentId,
				symbol: script.symbol,
				name: script.name,
				sector: script.sector,
				value: script.value,
				gaps: {},
				trend: "unknown" as Trend,
			};
			row.gaps[column.period] = script.versus;
			rows.set(script.instrumentId, row);
		}
	}
	const list = [...rows.values()].map((row) => ({ ...row, trend: trendOf(row.gaps, columns) }));
	list.sort((a, b) => trendRank(a, b) || a.symbol.localeCompare(b.symbol));
	return { columns, rows: list };
};

/** Turning weaker first, steady ahead last; within a trend, the furthest behind over the last month first. */
export const trendRank = (a: { trend: Trend; gaps: Gaps }, b: { trend: Trend; gaps: Gaps }): number => {
	const byTrend = TREND_ORDER[a.trend] - TREND_ORDER[b.trend];
	if (byTrend !== 0) return byTrend;
	const x = a.gaps["1m"] ?? null;
	const y = b.gaps["1m"] ?? null;
	if (x === y) return 0;
	if (x === null) return 1;
	if (y === null) return -1;
	return x - y;
};

/** How many rows are turning weaker. */
export const countTurning = (rows: readonly PeriodRow[]): number => rows.filter((r) => r.trend === "turning").length;
