import type { Sector } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { money } from "./dates.metrics";
import type { HeldMove } from "./held_moves.metrics.service";

// The arithmetic of the Sectors page: scripts' moves over some days added up
// by sector. No database here; `sectors.metrics.service.ts` brings the data.

/**
 * One sector's scripts put together. Its move is the value of the shares held
 * in it now against what the same shares were worth at the period's start:
 * a script's start value is its value now over (1 + its move), so the move
 * is each script's own, weighted by what it was worth at the start. Buying
 * and selling in between does not enter it. A script with no move counts in
 * the value and the share, not in the move.
 */
function sectorOf(
	sector: string | null,
	scripts: readonly HeldMove[],
	total: number,
	base: number | null,
): Sector {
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
	return {
		sector,
		value: money(value),
		share: total > 0 ? value / total : 0,
		move,
		versus: move === null || base === null ? null : move - base,
		change: move === null ? null : money(now - then),
		scripts: scripts.map(({ sector: _sector, ...script }) => script),
		ahead: scripts.filter((s) => s.versus !== null && s.versus >= 0).length,
		behind: scripts.filter((s) => s.versus !== null && s.versus < 0).length,
	};
}

/**
 * Every script held now, by the sector it is filed under: the named sectors
 * weakest against the baseline first (by the move alone without one, those
 * with no move last), and apart, the scripts with no sector known.
 * `moves` keeps its order (weakest first) inside each sector.
 */
export function bySector(
	moves: readonly HeldMove[],
	base: number | null,
): { total: number; sectors: Sector[]; unknown: Sector | null } {
	const total = moves.reduce((sum, s) => sum + Number(s.value), 0);
	const groups = new Map<string, HeldMove[]>();
	const unknown: HeldMove[] = [];
	for (const s of moves) {
		if (s.sector === null) {
			unknown.push(s);
			continue;
		}
		const list = groups.get(s.sector) ?? [];
		list.push(s);
		groups.set(s.sector, list);
	}
	const rank = (s: Sector) => s.versus ?? s.move;
	const sectors = [...groups]
		.map(([name, scripts]) => sectorOf(name, scripts, total, base))
		.sort((a, b) => {
			const x = rank(a);
			const y = rank(b);
			if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
			return x - y || (a.sector ?? "").localeCompare(b.sector ?? "");
		});
	return {
		total,
		sectors,
		unknown: unknown.length > 0 ? sectorOf(null, unknown, total, base) : null,
	};
}
