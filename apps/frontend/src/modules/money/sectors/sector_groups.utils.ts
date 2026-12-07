import type { Moves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import type { Sector, Sectors } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { type Column, type Gaps, type PeriodRow, type Trend, trendOf, trendRank } from "../holdings/periods.utils";

/**
 * Holdings by sector: the same rows the page would show, put under the
 * sector each share is in, in the order `money.sectors` gives (weakest
 * against the main baseline first), and the shares in no sector last. Only
 * lays out the server's figures; works none out.
 */

interface HoldingGroup<R> {
	/** The sector's name; null for the shares in none. */
	sector: string | null;
	/** Its figures from `money.sectors`; null for the shares in none, or while they load. */
	figures: Sector | null;
	rows: R[];
}

/** Rows under their sectors; a sector none of `rows` is in is left out. */
export const groupBySector = <R extends { instrumentId: string }>(
	rows: readonly R[],
	sectors: Sectors | undefined,
): HoldingGroup<R>[] => {
	const ordered = sectors?.sectors ?? [];
	const sectorOf = new Map<string, string>();
	for (const s of ordered) for (const script of s.scripts) if (s.sector) sectorOf.set(script.instrumentId, s.sector);
	const groups = ordered.map((figures): HoldingGroup<R> => ({ sector: figures.sector, figures, rows: [] }));
	const byName = new Map(groups.map((g) => [g.sector, g]));
	const none: HoldingGroup<R> = { sector: null, figures: null, rows: [] };
	for (const row of rows) (byName.get(sectorOf.get(row.instrumentId) ?? null) ?? none).rows.push(row);
	return [...groups, none].filter((g) => g.rows.length > 0);
};

/** Each script's gap to its sector's index, with the index's name; a script whose sector has none is absent. */
export const indexGaps = (sectors: Sectors | undefined): Map<string, { name: string; versus: number | null }> => {
	const out = new Map<string, { name: string; versus: number | null }>();
	for (const s of sectors?.sectors ?? []) {
		if (!s.index) continue;
		for (const script of s.scripts) out.set(script.instrumentId, { name: s.index.name, versus: script.versusIndex });
	}
	return out;
};

export interface PeriodGroup {
	sector: string | null;
	/** The sector's gap to the main baseline over each column. */
	gaps: Gaps;
	trend: Trend;
	rows: PeriodRow[];
}

/**
 * The Periods tab by sector: each sector's own gaps over every period (from
 * `money.moves`), read with the same rule as a script's, the sectors turning
 * weaker first; the scripts in no sector last.
 */
export const periodGroups = (moves: Moves, columns: readonly Column[], rows: readonly PeriodRow[]): PeriodGroup[] => {
	const groups = new Map<string | null, PeriodGroup>();
	for (const row of rows) {
		const group = groups.get(row.sector) ?? { sector: row.sector, gaps: {}, trend: "unknown", rows: [] };
		group.rows.push(row);
		groups.set(row.sector, group);
	}
	for (const column of columns) {
		const period = moves.periods.find((p) => p.period === column.period);
		for (const s of period?.sectors ?? []) {
			const group = groups.get(s.sector);
			if (group) group.gaps[column.period] = s.versus;
		}
	}
	const list = [...groups.values()].map((g) => ({ ...g, trend: trendOf(g.gaps, columns) }));
	const named = list.filter((g) => g.sector !== null);
	named.sort((a, b) => trendRank(a, b) || (a.sector ?? "").localeCompare(b.sector ?? ""));
	return [...named, ...list.filter((g) => g.sector === null)];
};
