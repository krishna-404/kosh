import { addDays, dayRange } from "./dates.metrics";
import type { ExternalFlow } from "./series.types.metrics";

// The value-over-time chart's days, and the days money went in or out of it.
// No database here; `returns.metrics.service.ts` brings the data.

/**
 * A window of up to this many days is drawn a point a day (a week or a month
 * has real days to read); a longer one is sampled down to this many points.
 */
export const CHART_POINTS = 186;

/** The chart's dates over a window: every day while it is short, evenly spread when long. */
export function chartDates(
	w: { from: string; to: string },
	start: string,
): string[] {
	const from = w.from < start ? addDays(start, -1) : w.from;
	const days = dayRange(from, w.to);
	if (days.length <= CHART_POINTS) return days;
	const step = (days.length - 1) / (CHART_POINTS - 1);
	return Array.from(
		{ length: CHART_POINTS },
		(_, i) => days[Math.round(i * step)] as string,
	);
}

interface ChartFlow {
	date: string;
	/** Net that day: + put in, − taken out. */
	amount: number;
	/** How many deposits and withdrawals made it. */
	count: number;
}

/**
 * The days money was put in or taken out, net per day, oldest first. Only
 * deposits and withdrawals: F&O, dividends and the rest are money moved for
 * the figures but not something the person put in or took out. `flows` are
 * already the selection's own (a transfer between two of its accounts is not
 * among them) and within the window.
 */
export function chartFlows(flows: readonly ExternalFlow[]): ChartFlow[] {
	const days = new Map<string, ChartFlow>();
	for (const f of flows) {
		if (f.what !== "deposit" && f.what !== "withdrawal") continue;
		const day = days.get(f.date) ?? { date: f.date, amount: 0, count: 0 };
		day.amount += f.amount;
		day.count += 1;
		days.set(f.date, day);
	}
	return [...days.values()]
		.map((d) => ({ ...d, amount: Math.round(d.amount * 100) / 100 }))
		.filter((d) => d.amount !== 0)
		.sort((a, b) => a.date.localeCompare(b.date));
}
