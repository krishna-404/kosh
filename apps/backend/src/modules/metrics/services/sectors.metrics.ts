import type { ScriptMove } from "@connected-repo/zod-schemas/kosh/moves.zod";
import type { SectorIndex } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import type { Sector } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { money } from "./dates.metrics";

// The arithmetic of sectors: scripts' moves over some days added up by
// sector, and each sector set against its own index. No database here;
// `sectors.metrics.service.ts` and `moves.metrics.service.ts` bring the data.

/** What a sector is compared with, and how it moved over the same days. */
export interface IndexMove {
	index: SectorIndex;
	move: number | null;
}

/**
 * Scripts put together. The move is the value of the shares held now against
 * what the same shares were worth at the period's start: a script's start
 * value is its value now over (1 + its move), so the move is each script's
 * own, weighted by what it was worth at the start. Buying and selling in
 * between does not enter it. A script with no move counts in the value, not
 * in the move.
 */
export function together(scripts: readonly ScriptMove[]): {
	value: number;
	move: number | null;
	change: number | null;
} {
	let value = 0;
	let now = 0;
	let then = 0;
	for (const s of scripts) {
		const v = Number(s.value);
		value += v;
		if (s.move === null || 1 + s.move <= 0) continue;
		now += v;
		then += v / (1 + s.move);
	}
	const move = then > 0 ? now / then - 1 : null;
	return { value, move, change: move === null ? null : now - then };
}

const less = (a: number | null, b: number | null) =>
	a === null || b === null ? null : a - b;

function sectorTotal(
	sector: string | null,
	scripts: readonly ScriptMove[],
	total: number,
	base: number | null,
	index: IndexMove | null,
): Sector {
	const { value, move, change } = together(scripts);
	return {
		sector,
		value: money(value),
		share: total > 0 ? value / total : 0,
		move,
		versus: less(move, base),
		change: change === null ? null : money(change),
		index: index && {
			...index.index,
			move: index.move,
			versus: less(move, index.move),
		},
		scripts: scripts.map((s) => ({
			...s,
			versusIndex: index ? less(s.move, index.move) : null,
		})),
		ahead: scripts.filter((s) => s.versus !== null && s.versus >= 0).length,
		behind: scripts.filter((s) => s.versus !== null && s.versus < 0).length,
	};
}

/** Scripts by sector, keeping their order; the shares with no sector under null. */
export function groupBySector(
	moves: readonly ScriptMove[],
): Map<string | null, ScriptMove[]> {
	const groups = new Map<string | null, ScriptMove[]>();
	for (const s of moves) {
		const list = groups.get(s.sector) ?? [];
		list.push(s);
		groups.set(s.sector, list);
	}
	return groups;
}

/**
 * Every script held now, by the sector it is filed under: the named sectors
 * weakest against the baseline first (by the move alone without one, those
 * with no move last), and apart, the scripts with no sector known. `moves`
 * keeps its order (weakest first) inside each sector. A sector in `indices`
 * is also set against its index.
 */
export function bySector(
	moves: readonly ScriptMove[],
	base: number | null,
	indices: ReadonlyMap<string, IndexMove> = new Map(),
): { total: number; sectors: Sector[]; unknown: Sector | null } {
	const total = moves.reduce((sum, s) => sum + Number(s.value), 0);
	const groups = groupBySector(moves);
	const unknown = groups.get(null);
	const rank = (s: Sector) => s.versus ?? s.move;
	const sectors = [...groups]
		.flatMap(([name, scripts]) =>
			name === null
				? []
				: [sectorTotal(name, scripts, total, base, indices.get(name) ?? null)],
		)
		.sort((a, b) => {
			const x = rank(a);
			const y = rank(b);
			if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
			return x - y || (a.sector ?? "").localeCompare(b.sector ?? "");
		});
	return {
		total,
		sectors,
		unknown: unknown ? sectorTotal(null, unknown, total, base, null) : null,
	};
}
