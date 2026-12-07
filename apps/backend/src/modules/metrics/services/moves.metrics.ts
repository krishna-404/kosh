import type { CloseSeries } from "@backend/modules/market-data/services/prices.market.service";
import { closeOn } from "@backend/modules/market-data/services/prices.market.service";
import type {
	DateRange,
	Period,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { addDays, rollingFrom } from "./dates.metrics";

// The arithmetic of "how it moved lately": where each period starts, and a
// share's own price move through the splits and bonuses in between. No
// database here; `moves.metrics.service.ts` brings the data.

/** The last market day on or before `today`, by a series that trades every market day. */
export function latestMarketDay(
	market: CloseSeries | undefined,
	today: string,
): { latest: string; previous: string } | null {
	if (!market) return null;
	const days = market.dates.filter((d) => d <= today);
	const latest = days.at(-1);
	const previous = days.at(-2);
	return latest && previous ? { latest, previous } : null;
}

/** The last day `market` traded on or before `date`; `date` itself when it has none. */
function marketDayOnOrBefore(
	market: CloseSeries | undefined,
	date: string,
): string {
	return market?.dates.filter((d) => d <= date).at(-1) ?? date;
}

/**
 * The market day whose close a period is measured from, rolling back from
 * `latest`: "1d" is the market day before it, "1w" the last close seven days
 * back or earlier, and so on, but never before the last close before `start`,
 * the selection's first day (which is where "all" starts).
 */
export function periodFrom(
	period: Period,
	market: CloseSeries | undefined,
	days: { latest: string; previous: string },
	start: string,
): string {
	if (period === "1d") return days.previous;
	// No further back than the selection goes: "3y" of a year-old account is all of it.
	const first = addDays(start, -1);
	const rolled = period === "all" ? first : rollingFrom(period, days.latest);
	return marketDayOnOrBefore(market, rolled < first ? first : rolled);
}

/**
 * The days picked by hand, as closes to compare: from the last market day
 * before the first day picked to the last market day picked. Null when that
 * holds no market day to move over.
 */
export function rangeSpan(
	market: CloseSeries | undefined,
	range: DateRange,
): { from: string; to: string } | null {
	const to = marketDayOnOrBefore(market, range.to);
	const from = marketDayOnOrBefore(market, addDays(range.from, -1));
	return from < to ? { from, to } : null;
}

/** A change to how many shares one holds: 2 for a 1:1 bonus or a split in two. */
export interface ShareFactor {
	date: string;
	factor: number;
}

/**
 * A share's price move from the close on `from` to the close on `to`, as a
 * fraction. A split or bonus in between multiplies the shares and divides the
 * price, so the later close is multiplied back by its factor. Null without a
 * close on or before `from`, or when the price has not been seen for ten days
 * before `to` (it stopped trading, or its prices stopped coming).
 */
export function priceMove(
	series: CloseSeries | undefined,
	from: string,
	to: string,
	factors: readonly ShareFactor[],
): number | null {
	const before = closeOn(series, from);
	const after = closeOn(series, to);
	const last = series?.dates.filter((d) => d <= to).at(-1);
	if (before === null || after === null || before <= 0 || !last) return null;
	if (last < addDays(to, -10)) return null;
	const factor = factors
		.filter((f) => f.date > from && f.date <= to)
		.reduce((product, f) => product * f.factor, 1);
	return (after * factor) / before - 1;
}
