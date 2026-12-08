import { formatDate, formatMonth } from "@connected-repo/ui-mui/format/date";
import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { SOLD } from "@frontend/copy/sold.copy";
import { type Sorts, sortByMany } from "./sort.utils";

/**
 * The small decisions behind the Sold tab: which way a figure went, when a
 * script was sold, which sales made money. Nothing here works out a figure
 * the API did not give — it only reads, orders and words what came back.
 */

/** Which way a figure went: up (ahead, profit), down (behind, loss), or level. */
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

/** Whether a script's sales made money: what they brought in and its dividends, less what was paid. Null when that is not known. */
export const exitOf = (script: Pick<SoldScript, "held">): "profit" | "loss" | null => {
	if (!script.held) return null;
	return Number(script.held.gain) < 0 ? "loss" : "profit";
};


/**
 * Had it been kept, which way that went: the kept shares' change less the
 * portfolio's (`gap`, already to a tenth of a point). Behind the portfolio is
 * the good news — selling was right — so it leans up.
 */
export const keptLean = (gap: number | null): Lean | null =>
	gap === null ? null : gap === 0 ? "level" : gap < 0 ? "up" : "down";

/** The columns the list sorts by: when it was sold, its profit, against the baseline while held, and had it been kept. */
export type SoldSortKey = "sold" | "result" | "held" | "kept";
export type SoldSorts = Sorts<SoldSortKey>;

/** As the server lists them: the newest sale first. */
export const DEFAULT_SOLD_SORTS: SoldSorts = [{ key: "sold", dir: "desc" }];

const soldFigure = (script: SoldScript, key: SoldSortKey): number | null => {
	if (key === "sold") return Date.parse(script.lastSold);
	if (key === "result") return script.held === null ? null : Number(script.held.gain);
	if (key === "held") return script.held?.vsBaseline == null ? null : Number(script.held.vsBaseline);
	return script.ifKept.gap;
};

/**
 * The scripts in the order of the columns chosen, each breaking the last
 * one's ties; one with no figure last; then the newest sale, then the name.
 */
export const sortSold = (scripts: readonly SoldScript[], sorts: SoldSorts): SoldScript[] =>
	sortByMany(
		scripts,
		sorts,
		soldFigure,
		(a, b) => b.lastSold.localeCompare(a.lastSold) || a.name.localeCompare(b.name),
	);
