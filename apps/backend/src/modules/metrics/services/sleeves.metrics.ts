import type { ViewKind } from "@connected-repo/zod-schemas/users/view.zod";
import type { AccountSeries, ExternalFlow } from "./series.types.metrics";

// The header's kinds (`users.view.kinds`) applied to one account's series.
// Equity and commodity together are the account as its statements show it,
// cash and all. One of them alone is a sleeve: only those holdings, their
// buys as money put in and their sales and dividends as money taken out,
// with no cash. F&O has no value to show; the screens add its rupees beside
// (ADR-032). No database here.

/** Which part of the holdings the kinds ask for: all of the account, or one sleeve. */
export function sleeveFor(
	kinds: readonly ViewKind[],
): "whole" | "equity" | "commodity" | "none" {
	const equity = kinds.includes("equity");
	const commodity = kinds.includes("commodity");
	if (equity && commodity) return "whole";
	if (equity) return "equity";
	if (commodity) return "commodity";
	return "none";
}

/** The series cut to the kinds asked for. A hand-entered asset belongs to the whole only. */
export function sleeveOf(
	s: AccountSeries,
	kinds: readonly ViewKind[],
): AccountSeries {
	const part = sleeveFor(kinds);
	if (part === "whole") return s;
	const keep = (id: string) =>
		part === "commodity"
			? s.commodityIds.has(id)
			: part === "equity" && !s.commodityIds.has(id);
	const n = s.dates.length;
	const value = new Float64Array(n);
	if (!s.asset && part !== "none")
		for (let d = 0; d < n; d++) {
			const c = s.commodity[d] as number;
			value[d] = part === "commodity" ? c : (s.securities[d] as number) - c;
		}
	const trades = s.asset ? [] : s.trades.filter((t) => keep(t.instrumentId));
	const dividends = s.asset
		? []
		: s.dividends.filter((d) => keep(d.instrumentId));
	const flows: ExternalFlow[] = [
		...trades.map(
			(t, i): ExternalFlow => ({
				id: `sleeve:${s.accountId}:${i}`,
				date: t.date,
				amount: t.side === "buy" ? t.value : -t.value,
				what: t.paidToBank ? "tendered" : t.side === "buy" ? "bought" : "sold",
			}),
		),
		...dividends.map(
			(d): ExternalFlow => ({
				id: `dividend:${d.id}`,
				date: d.date,
				amount: -d.amount,
				what: "dividend",
			}),
		),
	].sort((a, b) => a.date.localeCompare(b.date));
	return {
		...s,
		securities: value,
		commodity: part === "commodity" ? value : new Float64Array(n),
		cash: new Float64Array(n),
		total: value,
		flows,
		basis: trades.length > 0 ? "trades" : "none",
		trades,
		dividends,
		fno: [],
		interest: [],
		managerFees: [],
		quantities: new Map([...s.quantities].filter(([id]) => keep(id))),
		unpriced: s.unpriced.filter(keep),
	};
}
