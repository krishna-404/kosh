import {
	type CloseSeries,
	closeOn,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { Flow } from "@connected-repo/finance-math/flows";
import { type TwrResult, twr } from "@connected-repo/finance-math/twr";
import { xirr } from "@connected-repo/finance-math/xirr";
import type {
	DateRange,
	FiguresWindow,
	Period,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { addDays, dayRange, daysBetween, rollingFrom } from "./dates.metrics";
import {
	type Selection,
	type SelectionFlow,
	valueOn,
} from "./selection.metrics.service";
import type { DatedAmount } from "./series.types.metrics";

// Returns over a window of days for a selection already loaded: pure sums,
// no database.

export interface Window {
	/** The day before the first day counted: its closing value is the window's opening value. */
	from: string;
	to: string;
}

/**
 * The days a period or a picked range covers, within what the selection has:
 * a range counts from the close before its first day to its last day; a
 * period rolls back from today (`rollingFrom`).
 */
export function windowFor(
	s: Selection,
	period: Period,
	range: DateRange | null = null,
): Window {
	const whole = addDays(s.start ?? s.today, -1);
	const clamp = (from: string, to: string): Window => {
		const end = to > s.today ? s.today : to < whole ? whole : to;
		const start = from < whole ? whole : from > end ? end : from;
		return { from: start, to: end };
	};
	if (range) return clamp(addDays(range.from, -1), range.to);
	if (period === "all") return { from: whole, to: s.today };
	return clamp(rollingFrom(period, s.today), s.today);
}

/** The shortest window a script's yearly rate is given over: a month at its shortest. */
const YEARLY_FROM_DAYS = 28;

/**
 * A window as a list of figures states it. Over the whole history each
 * script's figures are since its first buy, as they always were; a shorter
 * window under a month gets no yearly rate, only the plain change.
 */
export function describeWindow(s: Selection, w: Window): FiguresWindow {
	const days = daysBetween(w.from, w.to);
	const whole = w.from <= addDays(s.start ?? s.today, -1);
	return {
		since: w.from,
		to: w.to,
		days,
		whole,
		yearly: whole || days >= YEARLY_FROM_DAYS,
	};
}

interface Core {
	opening: number;
	closing: number;
	flows: SelectionFlow[];
	xirr: number | null;
	solver: string;
	twr: TwrResult | null;
}

const solve = (flows: Flow[]): { rate: number | null; solver: string } => {
	if (flows.length < 2)
		return { rate: null, solver: "Not enough to work a return out from" };
	try {
		const result = xirr(flows);
		if (result.status === "converged")
			return {
				rate: result.rate,
				solver: `Solved in ${result.iterations} steps`,
			};
		if (result.status === "multiple_roots")
			return {
				rate: result.rate,
				solver: "More than one rate fits these flows; the lowest is shown",
			};
		return {
			rate: null,
			solver:
				result.status === "no_sign_change"
					? "No return can be worked out: money only went one way"
					: "No rate fits these flows",
		};
	} catch {
		return {
			rate: null,
			solver: "No return can be worked out from these flows",
		};
	}
};

/** The investor's-pocket flows for a window: put in is negative, taken out and value held positive. */
export const pocketFlows = (
	opening: number,
	flows: readonly DatedAmount[],
	closing: number,
	w: Window,
): Flow[] => [
	...(Math.abs(opening) >= 0.005 ? [{ date: w.from, amount: -opening }] : []),
	...flows.map((f) => ({ date: f.date, amount: -f.amount })),
	{ date: w.to, amount: closing },
];

/** A selection's own performance as a price series: 1 at its start, grown by its daily returns. */
export function selectionIndex(selection: Selection): CloseSeries | undefined {
	const w = windowFor(selection, "all");
	const twr = coreReturns(selection, w).twr;
	if (!twr || twr.dailyReturns.length === 0) return undefined;
	const dates: string[] = [w.from];
	const closes: number[] = [1];
	let level = 1;
	for (const r of twr.dailyReturns) {
		level *= 1 + r.value;
		dates.push(r.date);
		closes.push(level);
	}
	return { dates, closes };
}

export function coreReturns(s: Selection, w: Window): Core {
	const opening = valueOn(s, w.from);
	const closing = valueOn(s, w.to);
	const flows = s.flows.filter((f) => f.date > w.from && f.date <= w.to);
	const { rate, solver } = solve(pocketFlows(opening, flows, closing, w));

	let series: TwrResult | null = null;
	if (s.start !== null && w.to > w.from) {
		const inflow = new Map<string, number>();
		const outflow = new Map<string, number>();
		for (const f of flows)
			if (f.amount >= 0)
				inflow.set(f.date, (inflow.get(f.date) ?? 0) + f.amount);
			else outflow.set(f.date, (outflow.get(f.date) ?? 0) - f.amount);
		series = twr(
			dayRange(w.from, w.to).map((date) => ({
				date,
				value: valueOn(s, date),
				inflow: inflow.get(date) ?? 0,
				outflow: outflow.get(date) ?? 0,
			})),
		);
	}
	return { opening, closing, flows, xirr: rate, solver, twr: series };
}

/**
 * The same window with a fund manager's fees counted: paid from outside the
 * accounts, they are more money the holder put in that bought nothing — so
 * the value is unchanged and the return is lower. Null when no fee falls in
 * the window. (The time-weighted return is left as it was: it measures the
 * investments, not what they cost to have managed.)
 */
export function afterFees(s: Selection, core: Core, w: Window): Core | null {
	const fees = s.feeFlows.filter((f) => f.date > w.from && f.date <= w.to);
	if (fees.length === 0) return null;
	const flows = [...core.flows, ...fees].sort((a, b) =>
		a.date.localeCompare(b.date),
	);
	const { rate, solver } = solve(
		pocketFlows(core.opening, flows, core.closing, w),
	);
	return { ...core, flows, xirr: rate, solver };
}

interface Shadow {
	value: number | null;
	xirr: number | null;
	availableFrom: string | null;
	/** Units held after each flow, for drawing the path. */
	steps: { date: string; units: number }[];
}

/**
 * The same money, somewhere else: every rupee that went into the selection
 * (or one script) buys `prices` on the day it arrived, every rupee taken out
 * is sold from it. Deposits on a day the market is shut buy at the next close.
 */
export function shadowOf(
	core: { opening: number; flows: readonly DatedAmount[] },
	w: Window,
	prices: CloseSeries | undefined,
): Shadow {
	const first = prices?.dates[0];
	if (!prices || first === undefined)
		return { value: null, xirr: null, availableFrom: null, steps: [] };
	const steps: Shadow["steps"] = [];
	let units = 0;
	if (Math.abs(core.opening) >= 0.005) {
		const price = closeOn(prices, w.from) ?? closeOnOrAfter(prices, w.from);
		if (price) units = core.opening / price;
		steps.push({ date: w.from, units });
	}
	for (const f of core.flows) {
		const price = closeOnOrAfter(prices, f.date);
		if (!price) continue;
		units += f.amount / price;
		steps.push({ date: f.date, units });
	}
	const last = closeOn(prices, w.to);
	if (last === null)
		return { value: null, xirr: null, availableFrom: first, steps };
	const value = units * last;
	const { rate } = solve(pocketFlows(core.opening, core.flows, value, w));
	// The comparison is honest only from the day this benchmark has prices.
	const firstNeeded =
		Math.abs(core.opening) >= 0.005 ? w.from : (core.flows[0]?.date ?? w.from);
	return {
		value,
		xirr: rate,
		availableFrom: first > firstNeeded ? first : null,
		steps,
	};
}
