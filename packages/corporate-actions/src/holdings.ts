// What an account holds of each share on a day, through splits, bonuses,
// mergers and demergers. Pure; numbers in, numbers out.
//
// An event applies at the START of its ex-date: a trade on the ex-date is
// already in the new terms.

import { wholeShares } from "./swap.js";

export interface SignedTrade {
	instrumentId: string;
	/** YYYY-MM-DD */
	date: string;
	/** + bought, − sold. */
	quantity: number;
}

/**
 * A change in what is held without a trade.
 * - Split, bonus, consolidation: `counterpartId` null; the holding becomes `factor` times itself.
 * - Merger: the holding becomes `factor` shares of `counterpartId` per share; it is gone (`keep` false).
 * - Demerger: `factor` shares of `counterpartId` per share are added; the holding stays (`keep` true)
 *   and `costFraction` of its cost moves to the counterpart.
 */
export interface HoldingEvent {
	instrumentId: string;
	date: string;
	factor: number;
	counterpartId: string | null;
	keep: boolean;
	costFraction: number;
}

const byDate = <T extends { date: string }>(list: readonly T[]): T[] =>
	[...list].sort((a, b) => a.date.localeCompare(b.date));

/**
 * What `held` becomes under a factor. Shares are whole: the fractions a
 * consolidation, a merger or a demerger leaves are sold together and paid out
 * in cash, so 31 shares at 23 for 2 are 356, not 356.5. Units already held in
 * fractions (a fund's) stay exact.
 */
export function afterFactor(held: number, factor: number): number {
	const whole = Math.abs(held - Math.round(held)) < 1e-6;
	return whole ? wholeShares(held, factor) : held * factor;
}

/** Apply one event to a book of quantities. */
export function applyEvent(book: Map<string, number>, event: HoldingEvent): void {
	const held = book.get(event.instrumentId) ?? 0;
	if (Math.abs(held) <= 1e-9) return;
	if (event.counterpartId === null) {
		book.set(event.instrumentId, afterFactor(held, event.factor));
		return;
	}
	book.set(
		event.counterpartId,
		(book.get(event.counterpartId) ?? 0) + afterFactor(held, event.factor),
	);
	if (!event.keep) book.delete(event.instrumentId);
}

/** Every share's quantity at the start of `date` (trades before it, events on or before it). */
export function holdingsAtStartOf(
	trades: readonly SignedTrade[],
	events: readonly HoldingEvent[],
	date: string,
): Map<string, number> {
	const steps = [
		...events.filter((e) => e.date <= date).map((e) => ({ date: e.date, order: 0, e, t: null })),
		...trades.filter((t) => t.date < date).map((t) => ({ date: t.date, order: 1, e: null, t })),
	].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
	const book = new Map<string, number>();
	for (const step of steps) {
		if (step.e) applyEvent(book, step.e);
		else if (step.t)
			book.set(step.t.instrumentId, (book.get(step.t.instrumentId) ?? 0) + step.t.quantity);
	}
	return book;
}

/** The events that touch these shares, following mergers and demergers to the companies they lead to. */
export function eventsReaching(
	instrumentIds: Iterable<string>,
	events: readonly HoldingEvent[],
): HoldingEvent[] {
	const reached = new Set(instrumentIds);
	const out: HoldingEvent[] = [];
	for (const event of byDate(events)) {
		if (!reached.has(event.instrumentId)) continue;
		out.push(event);
		if (event.counterpartId) reached.add(event.counterpartId);
	}
	return out;
}

/**
 * Where money paid for a share on `date` ends up: the share itself, or —
 * after a merger or demerger — the companies it became, in proportion to
 * the cost carried. Fractions sum to 1. Used to carry what was invested and
 * when, so a merged holding keeps the history it was bought with.
 */
export function costShares(
	instrumentId: string,
	date: string,
	events: readonly HoldingEvent[],
): Map<string, number> {
	const shares = new Map<string, number>([[instrumentId, 1]]);
	for (const event of byDate(events)) {
		if (event.date <= date || event.counterpartId === null) continue;
		const share = shares.get(event.instrumentId);
		if (share === undefined) continue;
		const moving = event.keep ? share * event.costFraction : share;
		shares.set(event.counterpartId, (shares.get(event.counterpartId) ?? 0) + moving);
		if (event.keep) shares.set(event.instrumentId, share - moving);
		else shares.delete(event.instrumentId);
	}
	return shares;
}
