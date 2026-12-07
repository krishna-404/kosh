import {
	type CloseSeries,
	closeOn,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { DatedRupees } from "@connected-repo/corporate-actions/lots";

// The yardsticks a sale is judged by: the same money in the baseline, while
// the shares were held and since; and what shares come to today.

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

/**
 * Shares at today's closes, and the oldest close among them. Null worth when
 * one of them has no close by today.
 */
export function worthToday(
	shares: ReadonlyMap<string, number>,
	closes: ReadonlyMap<string, CloseSeries>,
	today: string,
): { worth: number | null; priceDate: string | null } {
	let worth: number | null = 0;
	let priceDate: string | null = null;
	for (const [id, quantity] of shares) {
		if (quantity <= 1e-9) continue;
		const series = closes.get(id);
		const close = closeOn(series, today);
		worth = worth === null || close === null ? null : worth + quantity * close;
		const on = series?.dates.filter((d) => d <= today).pop();
		if (on && (priceDate === null || on < priceDate)) priceDate = on;
	}
	return { worth, priceDate };
}

export const sum = (list: readonly { amount: number }[]): number =>
	list.reduce((total, d) => total + d.amount, 0);
