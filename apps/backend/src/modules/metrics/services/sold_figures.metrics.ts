import {
	type CloseSeries,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { DatedRupees } from "@connected-repo/corporate-actions/lots";

// The yardstick a sale is judged by: the same money in the baseline while
// the shares were held.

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
