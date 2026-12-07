import { db } from "@backend/db/db";
import {
	type CloseSeries,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import { sectorOf } from "@backend/modules/sectors/lib/sector_of.sectors";
import type { ScriptMove } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { addDays, money } from "./dates.metrics";
import { priceMove, type ShareFactor } from "./moves.metrics";
import type { Selection } from "./selection.metrics.service";

// The scripts a selection holds now and how each one's own price moved over
// some days: what `money.moves` lists under every period and what
// `money.sectors` adds up by sector. A script's move is its price's, through
// any split or bonus in between, so a range in the past moves the same
// shares that are held today.

/** One script held now, with what it takes to measure its price over any days. */
interface HeldScript {
	id: string;
	symbol: string;
	name: string;
	/** A superadmin's choice, else its holdings statement's; null when neither names one. */
	sector: string | null;
	quantity: number;
	closes: CloseSeries | undefined;
	factors: ShareFactor[];
}

/** Every script the selection holds now, with its closes from `from` on (and a little before). */
export async function loadHeldScripts(
	selection: Selection,
	from: string,
): Promise<HeldScript[]> {
	const held = new Map<string, number>();
	const factors = new Map<string, Map<string, ShareFactor>>();
	for (const s of selection.series) {
		for (const [id, quantity] of s.quantities)
			held.set(id, (held.get(id) ?? 0) + quantity);
		for (const e of s.events) {
			if (e.counterpartId !== null) continue;
			const mine = factors.get(e.instrumentId) ?? new Map();
			// The same split, seen in each account that held the share.
			mine.set(e.date, { date: e.date, factor: e.factor });
			factors.set(e.instrumentId, mine);
		}
	}
	const ids = [...held].filter(([, q]) => q > 1e-9).map(([id]) => id);
	if (ids.length === 0) return [];
	const [closes, instruments] = await Promise.all([
		loadCloses(ids, addDays(from, -14)),
		db.instruments
			.where({ id: { in: ids } })
			.select("id", "symbolCanonical", "name", "sector", "sectorChosen"),
	]);
	return instruments.map((i) => ({
		id: i.id,
		symbol: i.symbolCanonical,
		name: i.name,
		sector: sectorOf(i),
		quantity: held.get(i.id) ?? 0,
		closes: closes.get(i.id),
		factors: [...(factors.get(i.id)?.values() ?? [])],
	}));
}

/**
 * Each script's price move from the close on `from` (or its first close, when
 * its prices start later: `since`) to the close on `to`, and that less the
 * baseline's (`market`) move over the same days; no move without days to
 * measure. A script with no price at all is left out: it has no value to show.
 */
export function movesOver(
	scripts: readonly HeldScript[],
	span: { from: string; to: string } | null,
	market: CloseSeries | undefined,
): ScriptMove[] {
	const out: ScriptMove[] = [];
	for (const s of scripts) {
		const price = s.closes?.closes.at(-1);
		// Held now, priced at the latest close.
		if (price === undefined) continue;
		const value = s.quantity * price;
		const first = s.closes?.dates[0];
		// Prices that start inside the period: measure from the first one.
		const since =
			span && first !== undefined && first > span.from && first < span.to
				? first
				: null;
		const from = since ?? span?.from;
		const move =
			span && from !== undefined
				? priceMove(s.closes, from, span.to, s.factors)
				: null;
		const base =
			span && from !== undefined ? priceMove(market, from, span.to, []) : null;
		out.push({
			instrumentId: s.id,
			symbol: s.symbol,
			name: s.name,
			sector: s.sector,
			value: money(value),
			move,
			versus: move === null || base === null ? null : move - base,
			since,
			change: move === null ? null : money((value * move) / (1 + move)),
		});
	}
	return weakestFirst(out);
}

/** Weakest against the baseline first (by the move alone without one); those with no move last. */
function weakestFirst<T extends Pick<ScriptMove, "versus" | "move" | "symbol">>(
	list: T[],
): T[] {
	const rank = (s: T) => s.versus ?? s.move;
	return list.sort((a, b) => {
		const x = rank(a);
		const y = rank(b);
		if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
		return x - y || a.symbol.localeCompare(b.symbol);
	});
}
