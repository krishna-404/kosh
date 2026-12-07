import { addDays } from "@backend/modules/metrics/services/dates.metrics";

// Stretches of days (both ends included) and financial years: what a set of
// statements covers, and what is left of a year once they are taken out.
// Pure; dates are YYYY-MM-DD, so they compare as text.

export interface Stretch {
	from: string;
	to: string;
}

/** Sorted, with overlapping and touching stretches joined. */
export function mergeStretches(stretches: readonly Stretch[]): Stretch[] {
	const sorted = [...stretches]
		.filter((s) => s.from <= s.to)
		.sort((a, b) => a.from.localeCompare(b.from));
	const out: Stretch[] = [];
	for (const s of sorted) {
		const last = out[out.length - 1];
		if (last && s.from <= addDays(last.to, 1)) {
			if (s.to > last.to) last.to = s.to;
		} else out.push({ ...s });
	}
	return out;
}

/** What is left of `base` once every stretch of `cover` is taken out. */
export function subtractStretches(
	base: Stretch,
	cover: readonly Stretch[],
): Stretch[] {
	const left: Stretch[] = [];
	let from = base.from;
	for (const c of mergeStretches(cover)) {
		if (c.to < from) continue;
		if (c.from > base.to) break;
		if (c.from > from) left.push({ from, to: addDays(c.from, -1) });
		from = addDays(c.to, 1);
		if (from > base.to) return left;
	}
	if (from <= base.to) left.push({ from, to: base.to });
	return left;
}

/** The part of `a` inside `b`, or null. */
export function clipStretch(a: Stretch, b: Stretch): Stretch | null {
	const from = a.from > b.from ? a.from : b.from;
	const to = a.to < b.to ? a.to : b.to;
	return from <= to ? { from, to } : null;
}

export const coversDay = (cover: readonly Stretch[], day: string): boolean =>
	cover.some((s) => s.from <= day && day <= s.to);

export const touches = (cover: readonly Stretch[], s: Stretch): boolean =>
	cover.some((c) => clipStretch(c, s) !== null);

/** The financial year (1 Apr to 31 Mar) a day falls in, by its first calendar year. */
export const financialYearOf = (day: string): number => {
	const year = Number(day.slice(0, 4));
	return day.slice(5) >= "04-01" ? year : year - 1;
};

export const financialYear = (year: number): Stretch => ({
	from: `${year}-04-01`,
	to: `${year + 1}-03-31`,
});

/** "2025-06-10" → "2025-06". */
export const monthOf = (day: string): string => day.slice(0, 7);

/** The whole of a month: "2025-06" → 1 to 30 Jun 2025. */
export const monthStretch = (month: string): Stretch => {
	const [year, m] = month.split("-").map(Number) as [number, number];
	const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
	return {
		from: `${month}-01`,
		to: `${month}-${String(last).padStart(2, "0")}`,
	};
};
