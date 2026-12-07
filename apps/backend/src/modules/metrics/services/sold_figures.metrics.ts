import {
	type CloseSeries,
	closeOn,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { DatedRupees } from "@connected-repo/corporate-actions/lots";
import type { TwrResult } from "@connected-repo/finance-math/twr";

// The yardsticks a sale is judged by: the same money in the baseline while
// the shares were held; and, from the sale to today, the shares had they
// been kept, the money in the rest of the portfolio and in the baseline.

/**
 * The same money in the baseline, on the day of the sale: the rupees paid
 * for the shares put in on their own buy days, the dividends they were paid
 * taken out on their ex-dates — as Holdings sets every script against the
 * baseline — and what is left taken out on the sale day. Null when the
 * baseline has no price for one of those days.
 */
export function sameMoneyOnSaleDay(
	baseline: CloseSeries | undefined,
	bought: readonly DatedRupees[],
	paid: readonly DatedRupees[],
	saleDate: string,
): number | null {
	if (!baseline) return null;
	let units = 0;
	for (const [list, sign] of [
		[bought, 1],
		[paid, -1],
	] as const)
		for (const d of list) {
			const index = closeOnOrAfter(baseline, d.date);
			if (index === null) return null;
			units += (sign * d.amount) / index;
		}
	const out = closeOnOrAfter(baseline, saleDate);
	return out === null ? null : units * out;
}

export const sum = (list: readonly { amount: number }[]): number =>
	list.reduce((total, d) => total + d.amount, 0);

/** The money from a sale put into the baseline on the sale day (at the price it came out at), today. */
export function sameMoneyToday(
	baseline: CloseSeries | undefined,
	amount: number,
	saleDate: string,
	today: string,
): number | null {
	const into = closeOnOrAfter(baseline, saleDate);
	const now = closeOn(baseline, today);
	return into === null || now === null || into <= 0
		? null
		: (amount * now) / into;
}

/** Shares at today's closes. Null when one of them has no close by today. */
export function worthToday(
	shares: ReadonlyMap<string, number>,
	closes: ReadonlyMap<string, CloseSeries>,
	today: string,
): number | null {
	let worth = 0;
	for (const [id, quantity] of shares) {
		if (quantity <= 1e-9) continue;
		const close = closeOn(closes.get(id), today);
		if (close === null) return null;
		worth += quantity * close;
	}
	return worth;
}

/**
 * A rupee in the portfolio, day by day: 1 at the close of `from`, then each
 * day's time-weighted return linked on, so money put in or taken out is no
 * gain. What a sale's money would have done in the portfolio is its amount
 * times the index today over the index on the sale day.
 */
export function growthIndex(
	twr: TwrResult | null,
	from: string,
): Map<string, number> {
	const index = new Map([[from, 1]]);
	let growth = 1;
	for (const day of twr?.dailyReturns ?? []) {
		growth *= 1 + day.value;
		index.set(day.date, growth);
	}
	return index;
}

/** `amount`, taken from the close of `date` to the close of `today` on `index`. Null off its days. */
export function movedWith(
	index: ReadonlyMap<string, number>,
	amount: number,
	date: string,
	today: string,
): number | null {
	const start = index.get(date);
	const end = index.get(today);
	return start === undefined || end === undefined || start <= 0
		? null
		: (amount * end) / start;
}
