import {
	type CloseSeries,
	closeOn,
} from "@backend/modules/market-data/services/prices.market.service";
import {
	costShares,
	holdingsAtStartOf,
} from "@connected-repo/corporate-actions/holdings";
import { addDays } from "./dates.metrics";
import type { Selection } from "./selection.metrics.service";
import type { AccountSeries } from "./series.types.metrics";

// What each share held was worth at the close of a past day — where a window
// starts, or ends when its days were picked in the past. Pure.

interface HeldOn {
	instrumentId: string;
	quantity: number;
	/** The last price paid for it up to that day: its worth when there is no close. */
	lastPaid: number;
	/** The shares this one's money ends up in by today (`costShares`), and how much of it each. */
	becomes: Map<string, number>;
}

/** What one account held at the close of `date`: trades that day counted, actions up to it. */
export function heldBy(s: AccountSeries, date: string): HeldOn[] {
	if (s.asset || s.start === null || date < s.start) return [];
	const trades = s.trades.filter((t) => t.date <= date);
	const book = holdingsAtStartOf(
		trades.map((t) => ({
			instrumentId: t.instrumentId,
			date: t.date,
			quantity: t.side === "buy" ? t.quantity : -t.quantity,
		})),
		s.events.filter((e) => e.date <= date),
		addDays(date, 1),
	);
	const out: HeldOn[] = [];
	for (const [instrumentId, quantity] of book) {
		// More sold than Kosh saw bought: earlier history is missing; it is worth nothing here, as in the series.
		if (quantity <= 1e-9) continue;
		out.push({
			instrumentId,
			quantity,
			lastPaid:
				trades.filter((t) => t.instrumentId === instrumentId).at(-1)?.price ??
				0,
			becomes: costShares(instrumentId, date, s.events),
		});
	}
	return out;
}

/** What the selection held at the close of `date`, account by account. */
export const heldOn = (selection: Selection, date: string): HeldOn[] =>
	selection.series.flatMap((s) => heldBy(s, date));

/**
 * Those holdings' worth at the close of `date`, given to the shares each
 * became — the same way a trade's money is (so a share that later merged into
 * another counts under the one it became).
 */
export function worthOn(
	held: readonly HeldOn[],
	date: string,
	closes: ReadonlyMap<string, CloseSeries>,
): Map<string, number> {
	const out = new Map<string, number>();
	for (const h of held) {
		const price = closeOn(closes.get(h.instrumentId), date) ?? h.lastPaid;
		for (const [instrumentId, fraction] of h.becomes)
			out.set(
				instrumentId,
				(out.get(instrumentId) ?? 0) + h.quantity * price * fraction,
			);
	}
	return out;
}
