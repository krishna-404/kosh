import {
	type CloseSeries,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { DatedRupees } from "@connected-repo/corporate-actions/lots";
import {
	coreReturns,
	type Selection,
	windowFor,
} from "./returns.metrics.service";

// The two yardsticks a sale is judged by, apart: the baseline for the time
// the shares were held, the portfolio itself for the time since.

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

/**
 * How a rupee in the selection grew from the end of a day to today: its
 * time-weighted return over those days, so money added or taken out does
 * not move it. The money from a sale, kept in the portfolio, grows by this.
 */
export function portfolioGrowthAfter(
	selection: Selection,
): (date: string) => number {
	const daily =
		coreReturns(selection, windowFor(selection, "all")).twr?.dailyReturns ?? [];
	const linked = new Map<string, number>();
	let growth = 1;
	for (const r of daily) {
		growth *= 1 + r.value;
		linked.set(r.date, growth);
	}
	const first = daily[0]?.date ?? selection.today;
	return (date) => growth / (linked.get(date) ?? (date < first ? 1 : growth));
}

export const sum = (list: readonly DatedRupees[]): number =>
	list.reduce((total, d) => total + d.amount, 0);
