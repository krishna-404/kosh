// What shares that were sold would have become, had they been kept. Pure;
// numbers in, numbers out.

import { applyEvent, eventsReaching, type HoldingEvent } from "./holdings.js";

/** Cash a share paid on each share held going into its ex-date: a dividend, as announced. */
export interface Payout {
	instrumentId: string;
	/** The ex-date, YYYY-MM-DD. */
	date: string;
	perShare: number;
}

export interface Kept {
	/** The shares they became, by share: the same one, or the companies a merger or demerger led to. */
	shares: Map<string, number>;
	/** What their dividends would have paid since the sale, in rupees. */
	paid: number;
}

/**
 * `quantity` shares of `instrumentId`, sold on `date`, kept instead: every
 * later split, bonus, consolidation, merger and demerger applied to them,
 * and every dividend they would have been paid.
 *
 * The sale was in its own day's terms, so only events after that day count.
 * A dividend counts when its ex-date is after the sale (one on the day of
 * the sale was paid to the seller), on the shares held going into it —
 * before an event on the same day, as Kosh counts the dividends held shares
 * are paid.
 */
export function keptSince(
	instrumentId: string,
	quantity: number,
	date: string,
	events: readonly HoldingEvent[],
	payouts: readonly Payout[],
): Kept {
	const steps = [
		...payouts.filter((p) => p.date > date).map((p) => ({ date: p.date, order: 0, p, e: null })),
		...eventsReaching(
			[instrumentId],
			events.filter((e) => e.date > date),
		).map((e) => ({ date: e.date, order: 1, p: null, e })),
	].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

	const shares = new Map<string, number>([[instrumentId, quantity]]);
	let paid = 0;
	for (const step of steps) {
		if (step.e) applyEvent(shares, step.e);
		else if (step.p) paid += (shares.get(step.p.instrumentId) ?? 0) * step.p.perShare;
	}
	return { shares, paid };
}
