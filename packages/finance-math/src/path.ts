import type { DailyReturn } from "./twr.js";

// The path the money took, from the daily time-weighted returns: what ₹100
// kept in all along became, how far below its best it sank, and each
// month's result. What the risk notes draw; the figures themselves are in risk.ts.

export type MonthReturn = {
	/** YYYY-MM */
	month: string;
	value: number;
};

/** Each calendar month's return, linked from its days: ∏(1 + r) − 1. Oldest first. */
export function monthlyReturns(returns: readonly DailyReturn[]): MonthReturn[] {
	const months: MonthReturn[] = [];
	let month = "";
	let growth = 1;
	for (const r of returns) {
		const m = r.date.slice(0, 7);
		if (m !== month) {
			if (month) months.push({ month, value: growth - 1 });
			month = m;
			growth = 1;
		}
		growth *= 1 + r.value;
	}
	if (month) months.push({ month, value: growth - 1 });
	return months;
}

/**
 * What `start` kept in from the first day would be on each of `dates`
 * (ascending): the returns up to and including that date, linked. A date
 * before the first return is still `start`.
 */
export function growthOnDates(
	returns: readonly DailyReturn[],
	dates: readonly string[],
	start = 100,
): number[] {
	const out: number[] = [];
	let growth = 1;
	let i = 0;
	for (const date of dates) {
		while (i < returns.length && (returns[i] as DailyReturn).date <= date) {
			growth *= 1 + (returns[i] as DailyReturn).value;
			i++;
		}
		out.push(start * growth);
	}
	return out;
}

/**
 * How far below its highest so far the money was on each of `dates`, as a
 * fraction at or below 0 (−0.2 is 20% below). Each date carries the deepest
 * point since the date before, so a chart drawn from a sample never hides
 * the bottom of a fall.
 */
export function underwaterOnDates(
	returns: readonly DailyReturn[],
	dates: readonly string[],
): number[] {
	const out: number[] = [];
	let index = 1;
	let peak = 1;
	let current = 0;
	let i = 0;
	for (const date of dates) {
		let deepest: number | null = null;
		while (i < returns.length && (returns[i] as DailyReturn).date <= date) {
			index *= 1 + (returns[i] as DailyReturn).value;
			peak = Math.max(peak, index);
			current = index / peak - 1;
			deepest = deepest === null ? current : Math.min(deepest, current);
			i++;
		}
		out.push(deepest ?? current);
	}
	return out;
}

export type Recovery = {
	/** The first day the money was back at the high it fell from; null while it is not. */
	recovered: string | null;
	/** How far below its highest ever it is on the last day: 0 when at a new high. */
	belowNow: number;
};

/** After the fall that bottomed on `troughDate`: when it was made good, and where things stand now. */
export function recoveryAfter(returns: readonly DailyReturn[], troughDate: string): Recovery {
	let index = 1;
	let peak = 1;
	let highBeforeTrough: number | null = null;
	let recovered: string | null = null;
	for (const r of returns) {
		index *= 1 + r.value;
		if (r.date <= troughDate) {
			peak = Math.max(peak, index);
			if (r.date === troughDate) highBeforeTrough = peak;
			continue;
		}
		if (recovered === null && highBeforeTrough !== null && index >= highBeforeTrough) recovered = r.date;
		peak = Math.max(peak, index);
	}
	return { recovered, belowNow: peak > 0 ? Math.max(0, 1 - index / peak) : 0 };
}
