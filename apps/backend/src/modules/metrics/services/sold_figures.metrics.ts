import {
	type CloseSeries,
	closeOn,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { DatedRupees } from "@connected-repo/corporate-actions/lots";
import type { DailyReturn } from "@connected-repo/finance-math/twr";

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
 * `amount` from the close of `date` to the close of `today`, moved by the
 * portfolio's daily time-weighted returns (`days`, oldest first) in between,
 * so money put in or taken out is no gain. Only the sale's own days count:
 * a day the portfolio's value fell to nothing (or below) years before says
 * nothing about it. One inside its days leaves no answer (null), and so do
 * days the returns do not reach.
 */
export function movedWith(
	days: readonly DailyReturn[],
	amount: number,
	date: string,
	today: string,
): number | null {
	const last = days.at(-1);
	if (date >= today) return amount;
	if (!last || last.date < today) return null;
	let growth = 1;
	for (const day of days) {
		if (day.date <= date || day.date > today) continue;
		if (1 + day.value <= 0) return null;
		growth *= 1 + day.value;
	}
	return amount * growth;
}
