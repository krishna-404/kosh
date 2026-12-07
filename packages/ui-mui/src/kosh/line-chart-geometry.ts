// The arithmetic behind `LineChart`'s pins and range selection: where a date
// sits among the chart's points, which pins are too close to draw apart, and
// which days a drag covered. No React here, so it is tested on its own.

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string): number =>
	Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * Where `date` falls among `dates` (ISO, oldest first) as a fractional index:
 * 3 on the fourth point, 3.5 halfway to the fifth when the points are sampled
 * days apart. Null outside the first and last date.
 */
export function dateIndex(date: string, dates: readonly string[]): number | null {
	const first = dates[0];
	const last = dates[dates.length - 1];
	if (first === undefined || last === undefined || date < first || date > last) return null;
	// The first point on or after the date.
	let low = 0;
	let high = dates.length - 1;
	while (low < high) {
		const mid = (low + high) >> 1;
		if ((dates[mid] as string) < date) low = mid + 1;
		else high = mid;
	}
	const at = dates[low] as string;
	if (at === date || low === 0) return low;
	const before = dates[low - 1] as string;
	const span = daysBetween(before, at);
	return span > 0 ? low - 1 + daysBetween(before, date) / span : low;
}

/** The point whose reading holds `date`: the first on or after it (a sampled point stands for the days since the one before). */
export const pointOf = (date: string, dates: readonly string[]): number | null => {
	const index = dateIndex(date, dates);
	return index === null ? null : Math.max(0, Math.ceil(index - 1e-9));
};

export interface PinGroup<T> {
	/** Where the group is drawn: the middle of its members. */
	x: number;
	/** Oldest first. */
	members: T[];
}

/**
 * Pins closer than `gap` px drawn as one. The two closest are joined first,
 * again and again, until every group is at least `gap` from the next — so a
 * group never covers another, however the pins fall.
 */
export function groupPins<T extends { x: number }>(pins: readonly T[], gap: number): PinGroup<T>[] {
	const groups: PinGroup<T>[] = [...pins]
		.sort((a, b) => a.x - b.x)
		.map((pin) => ({ x: pin.x, members: [pin] }));
	for (;;) {
		let closest = -1;
		let distance = gap;
		for (let i = 0; i + 1 < groups.length; i++) {
			const apart = (groups[i + 1] as PinGroup<T>).x - (groups[i] as PinGroup<T>).x;
			if (apart < distance) {
				distance = apart;
				closest = i;
			}
		}
		if (closest < 0) return groups;
		const left = groups[closest] as PinGroup<T>;
		const right = groups[closest + 1] as PinGroup<T>;
		const members = [...left.members, ...right.members];
		groups.splice(closest, 2, { x: members.reduce((sum, m) => sum + m.x, 0) / members.length, members });
	}
}

/** A drag shorter than this, in px, is a click. */
export const MIN_DRAG = 4;

/**
 * A drag across the plot, from `startPx` to `endPx` (offsets from the plot's
 * left edge), as the first and last point it covers. Null when it was a
 * click: under `MIN_DRAG` px, or both ends on the same point.
 */
export function rangeFromPixels(
	startPx: number,
	endPx: number,
	plotWidth: number,
	last: number,
	minDrag = MIN_DRAG,
): { from: number; to: number } | null {
	if (last < 1 || Math.abs(endPx - startPx) < minDrag) return null;
	const point = (px: number) => Math.min(last, Math.max(0, Math.round((px / Math.max(1, plotWidth)) * last)));
	const a = point(startPx);
	const b = point(endPx);
	if (a === b) return null;
	return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** Round steps (1, 2, 2.5, 5 × 10ⁿ) that give about `count` ticks from 0 or the low end up. */
export const niceTicks = (min: number, max: number, count = 4): number[] => {
	if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
	if (max <= min) return [min];
	const raw = (max - min) / count;
	const power = 10 ** Math.floor(Math.log10(raw));
	const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
	const start = Math.floor(min / step) * step;
	const ticks: number[] = [];
	for (let v = start; v <= max + step * 0.999; v += step) ticks.push(Number(v.toPrecision(12)));
	return ticks;
};

/** The first index of each calendar year in `dates`, thinned so labels never touch. */
export const yearMarks = (dates: readonly string[], plotWidth: number): { index: number; year: string }[] => {
	const marks: { index: number; year: string }[] = [];
	for (let i = 1; i < dates.length; i++) {
		const year = (dates[i] as string).slice(0, 4);
		if (year !== (dates[i - 1] as string).slice(0, 4)) marks.push({ index: i, year });
	}
	const every = Math.max(1, Math.ceil(marks.length / Math.max(1, Math.floor(plotWidth / 56))));
	return marks.filter((_, i) => (marks.length - 1 - i) % every === 0);
};
