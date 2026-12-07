import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import { costShares } from "@connected-repo/corporate-actions/holdings";
import {
	type LotTrade,
	saleLots,
} from "@connected-repo/corporate-actions/lots";
import type { Window } from "./window.metrics";

// Profit and loss, split three ways (`pnl.zod.ts`): what sales made over what
// their shares cost, the dividends, and the change in value of what is still
// held. Pure; numbers in, numbers out.

/** A share held when the window starts: it counts as bought that day, at its value then. */
export interface OpeningLot {
	instrumentId: string;
	quantity: number;
	value: number;
}

interface Realised {
	amount: number;
	/** More was sold than any buy accounts for. */
	unmatched: boolean;
}

/**
 * What each sale inside the window made, per script its money is counted
 * under (as Holdings counts a trade: the share it became by today, through
 * mergers and demergers). A sale takes the oldest shares first; a share held
 * when the window starts costs its value then (`opening`), a share bought
 * inside it what was paid. `opening` is in the terms of the window's first
 * close, so only the actions after it apply.
 */
export function realisedIn(
	trades: readonly LotTrade[],
	events: readonly HoldingEvent[],
	opening: readonly OpeningLot[],
	w: Window,
): Map<string, Realised> {
	const lots: LotTrade[] = [
		...opening
			.filter((o) => o.quantity > 1e-9)
			.map(
				(o): LotTrade => ({
					instrumentId: o.instrumentId,
					date: w.from,
					side: "buy",
					quantity: o.quantity,
					value: o.value,
				}),
			),
		...trades.filter((t) => t.date > w.from && t.date <= w.to),
	];
	const out = new Map<string, Realised>();
	const after = events.filter((e) => e.date > w.from);
	for (const sale of saleLots(lots, after, [])) {
		if (sale.sale.quantity <= 0) continue;
		const cost = sale.bought.reduce((sum, b) => sum + b.amount, 0);
		const made = sale.sale.value - cost;
		for (const [instrumentId, fraction] of costShares(
			sale.sale.instrumentId,
			sale.sale.date,
			events,
		)) {
			if (fraction <= 1e-12) continue;
			const before = out.get(instrumentId) ?? { amount: 0, unmatched: false };
			out.set(instrumentId, {
				amount: before.amount + made * fraction,
				unmatched: before.unmatched || sale.unmatched > 1e-6,
			});
		}
	}
	return out;
}

export interface Split {
	made: number;
	realised: number;
	unrealised: number;
	dividends: number;
}

/** A script's gain over the window in three: sales, dividends, and the rest — the change in value of what is held. */
export const splitGain = (
	gain: number,
	realised: number,
	dividends: number,
): Split => ({
	made: gain,
	realised,
	dividends,
	unrealised: gain - realised - dividends,
});

export const addSplits = (list: readonly Split[]): Split =>
	list.reduce(
		(sum, s) => ({
			made: sum.made + s.made,
			realised: sum.realised + s.realised,
			unrealised: sum.unrealised + s.unrealised,
			dividends: sum.dividends + s.dividends,
		}),
		{ made: 0, realised: 0, unrealised: 0, dividends: 0 },
	);

/**
 * What the money made in the window, as "How the money moved" says it: worth
 * at the end and taken out, less worth at the start and put in (cash moved
 * to or from F&O, kept apart, is already in those, ADR-040).
 */
export const madeOf = (m: {
	opening: number;
	closing: number;
	putIn: number;
	takenOut: number;
}): number => m.closing + m.takenOut - m.opening - m.putIn;

interface Parts {
	interest: number;
	charges: number;
	fno: number;
}

/**
 * Whatever cash moved that no part names: the total made, less the scripts'
 * three parts, interest, F&O's result and the charges. Never hidden — the
 * parts and it add up to `made` exactly.
 */
export const otherOf = (made: number, scripts: Split, p: Parts): number =>
	made - scripts.made - p.interest - p.fno + p.charges;

/**
 * Scripts added up by sector, biggest loss first; the ones with no sector
 * known last, whatever they made.
 */
export function bySector<T extends Split & { sector: string | null }>(
	scripts: readonly T[],
): (Split & { sector: string | null; scripts: number })[] {
	const groups = new Map<string | null, T[]>();
	for (const s of scripts)
		groups.set(s.sector, [...(groups.get(s.sector) ?? []), s]);
	return [...groups]
		.map(([sector, list]) => ({
			sector,
			scripts: list.length,
			...addSplits(list),
		}))
		.sort(
			(a, b) =>
				Number(a.sector === null) - Number(b.sector === null) ||
				a.made - b.made ||
				(a.sector ?? "").localeCompare(b.sector ?? ""),
		);
}
