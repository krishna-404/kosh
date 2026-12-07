import type { ChartPin } from "@connected-repo/ui-mui/kosh/LineChart";
import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { SCRIPT } from "@frontend/copy/holdings.copy";
import { historyLine } from "./history.utils";
import { priceWords, quantityWords } from "./holdings.utils";

/**
 * What was done with a script, as pins under its price chart: each day it
 * was bought, added to or sold (up for money in, down for money out, netted
 * over the day), and each split, bonus, merger or broker's credit (a
 * diamond: no money moved). Dividends are left out: they are not something
 * the person did. Only days the chart shows.
 */
interface PricePin extends ChartPin {
	/** What happened that day, a line each, oldest first. */
	lines: string[];
}

export const pricePins = (history: readonly ShareEvent[], from: string, to: string): PricePin[] => {
	const oldestFirst = [...history].reverse();
	const firstBuy = oldestFirst.find((e) => e.kind === "trade" && e.side === "buy")?.date ?? null;
	const byDay = new Map<string, PricePin>();
	for (const event of oldestFirst) {
		if (event.kind === "dividend" || event.date < from || event.date > to) continue;
		const pin = byDay.get(event.date) ?? { date: event.date, amount: 0, count: 0, event: true, lines: [] };
		pin.count += 1;
		if (event.kind === "trade") {
			pin.event = false;
			pin.amount += (event.side === "buy" ? 1 : -1) * Number(event.value);
			pin.lines.push(
				// A buy after the first is more of what was already bought.
				event.side === "buy" && !event.of && firstBuy !== null && event.date > firstBuy
					? SCRIPT.tradeLine(SCRIPT.added, quantityWords(event.quantity), priceWords(event.price))
					: historyLine(event),
			);
		} else pin.lines.push(historyLine(event));
		byDay.set(event.date, pin);
	}
	return [...byDay.values()];
};

/**
 * The baseline's closes started at the script's price on the first day both
 * have one, so the two lines part only as they move. Null where the baseline
 * has none, or everywhere when they share no day.
 */
export const fromSamePrice = (closes: readonly number[], baseline: readonly (number | null)[]): (number | null)[] => {
	const start = baseline.findIndex((b, i) => b !== null && b > 0 && closes[i] !== undefined);
	if (start === -1) return baseline.map(() => null);
	const scale = (closes[start] as number) / (baseline[start] as number);
	return baseline.map((b, i) => (b === null || i < start ? null : b * scale));
};
