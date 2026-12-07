import type { CloseSeries } from "@backend/modules/market-data/services/prices.market.service";
import { closeOn } from "@backend/modules/market-data/services/prices.market.service";
import type { MovePeriod } from "@connected-repo/zod-schemas/kosh/moves.zod";
import { addDays } from "./dates.metrics";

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

/**
 * The day whose close a period is measured from: the day before it starts.
 * Each period is to date and holds `latest`, the latest market day: its week
 * (from Monday), month, quarter (Jan, Apr, Jul, Oct) or calendar year; the
 * day is measured from the market day before it.
 */
export function periodFrom(
	period: MovePeriod,
	latest: string,
	previous: string,
): string {
	const [year, month] = latest.split("-").map(Number) as [number, number];
	const pad = (n: number) => String(n).padStart(2, "0");
	switch (period) {
		case "day":
			return previous;
		case "week": {
			// 0 = Sunday; the week starts on Monday.
			const weekday = new Date(`${latest}T00:00:00Z`).getUTCDay();
			return addDays(latest, -((weekday + 6) % 7) - 1);
		}
		case "month":
			return addDays(`${year}-${pad(month)}-01`, -1);
		case "quarter":
			return addDays(`${year}-${pad(month - ((month - 1) % 3))}-01`, -1);
		case "year":
			return addDays(`${year}-01-01`, -1);
	}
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
