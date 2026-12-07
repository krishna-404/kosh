import { formatDate, formatMonth } from "@connected-repo/ui-mui/format/date";
import type { SoldAfter, SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { SOLD } from "@frontend/copy/sold.copy";

/**
 * The small decisions behind the Sold tab: which way a figure went, when a
 * script was sold, what its money went into. Nothing here works out a figure
 * the API did not give — it only reads, orders and words what came back.
 */

/** Which way a figure went: up (ahead, paid off), down (behind, cost), or level. */
export type Lean = "up" | "down" | "level";

/** Null when there is no figure. Under half a rupee either way is level. */
export const leanOf = (amount: string | number | null | undefined): Lean | null => {
	if (amount === null || amount === undefined) return null;
	const n = Number(amount);
	if (Math.abs(n) < 0.5) return "level";
	return n > 0 ? "up" : "down";
};

/** The colour of a lean: good news, bad news, level, or no figure. */
export const inkOf = (lean: Lean | null): "pos" | "neg" | "ink" | "ink3" =>
	lean === "up" ? "pos" : lean === "down" ? "neg" : lean === "level" ? "ink" : "ink3";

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

/** What a sale's money went into, the most first: two names, then how many more. Null when none of it went into shares. */
export const intoWords = (into: SoldAfter["into"]): string | null =>
	into.length === 0
		? null
		: SOLD.intoNames(
				into.slice(0, 2).map((i) => i.symbol),
				into.length - 2,
			);
