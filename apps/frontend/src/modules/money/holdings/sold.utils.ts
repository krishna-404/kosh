import { formatDate, formatMonth } from "@connected-repo/ui-mui/format/date";
import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { SOLD } from "@frontend/copy/sold.copy";

/**
 * The small decisions behind the Sold tab: which way a sale went, when it
 * happened, the longest bar. Nothing here works out a figure the API did
 * not give — it only reads, orders and words what came back.
 */

/** Which way selling went: saved money, cost money, or neither to the rupee. */
export type Verdict = "saved" | "cost" | "level";

/** Null when there is no figure (no price today). Under half a rupee either way is level. */
export const verdictOf = (result: string | number | null): Verdict | null => {
	if (result === null) return null;
	const n = Number(result);
	if (Math.abs(n) < 0.5) return "level";
	return n > 0 ? "saved" : "cost";
};

/** What keeping would have come to: worth today plus the dividends since. Null with no price today. */
export const keptOf = (script: Pick<SoldScript, "worthToday" | "dividends">): number | null =>
	script.worthToday === null ? null : Number(script.worthToday) + Number(script.dividends);

/** When it was sold: the day for one sale; the months for several, the year once when they share it. */
export const soldWhen = (script: Pick<SoldScript, "sales" | "firstSold" | "lastSold">): string => {
	if (script.sales === 1) return formatDate(script.firstSold);
	const from = formatMonth(script.firstSold);
	const to = formatMonth(script.lastSold);
	if (from === to) return SOLD.salesIn(script.sales, from);
	const sameYear = script.firstSold.slice(0, 4) === script.lastSold.slice(0, 4);
	// "Mar 2025" → "Mar" when the year is said once, at the end.
	return SOLD.salesOver(script.sales, sameYear ? from.replace(/\s\d{4}$/, "") : from, to, sameYear);
};

/** The longest bar on the saved-or-cost scale: the biggest result among the rows, either way. */
export const largestResult = (scripts: readonly Pick<SoldScript, "result">[]): number =>
	scripts.reduce((max, script) => Math.max(max, Math.abs(Number(script.result ?? 0))), 0);
