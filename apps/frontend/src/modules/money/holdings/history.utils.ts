import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { kindWord } from "@frontend/copy/corporate_actions.copy";
import { SCRIPT } from "@frontend/copy/holdings.copy";
import { priceWords, quantityWords } from "./holdings.utils";

export type HistoryFilter = "all" | "trades" | "actions" | "dividends";

const FILTER_OF: Record<ShareEvent["kind"], Exclude<HistoryFilter, "all">> = {
	trade: "trades",
	credit: "trades",
	action: "actions",
	dividend: "dividends",
};

export const inFilter = (event: ShareEvent, filter: HistoryFilter): boolean =>
	filter === "all" || FILTER_OF[event.kind] === filter;

/** "All", then only the kinds there are, in a fixed order. */
export const historyFilters = (history: readonly ShareEvent[]): HistoryFilter[] => {
	const present = new Set(history.map((event) => FILTER_OF[event.kind]));
	return ["all", ...(["trades", "actions", "dividends"] as const).filter((f) => present.has(f))];
};

/** What happened, in one line. */
export const historyLine = (event: ShareEvent): string => {
	switch (event.kind) {
		case "trade": {
			const side = event.side === "buy" ? SCRIPT.bought : SCRIPT.sold;
			return event.of
				? SCRIPT.tradeOfLine(side, quantityWords(event.quantity), event.of.symbol, priceWords(event.price))
				: SCRIPT.tradeLine(side, quantityWords(event.quantity), priceWords(event.price));
		}
		case "credit":
			return SCRIPT.creditLine(quantityWords(event.quantity));
		case "dividend":
			return SCRIPT.dividendLine(priceWords(event.amountPerShare), quantityWords(event.quantity));
		case "action":
			return actionLine(event);
	}
};

const actionLine = (event: Extract<ShareEvent, { kind: "action" }>): string => {
	const before = quantityWords(event.quantityBefore);
	const after = event.quantityAfter === null ? null : quantityWords(event.quantityAfter);
	const kind = kindWord(event.actionType);
	if (event.other && event.direction) {
		const other = event.other.name || event.other.symbol;
		if (event.actionType === "merger")
			return event.direction === "out"
				? SCRIPT.mergedInto(other, before, after)
				: SCRIPT.mergedFrom(other, before, after);
		if (event.actionType === "demerger")
			return event.direction === "out"
				? SCRIPT.demergedOut(other, after)
				: SCRIPT.demergedFrom(other, before, after);
	}
	if (event.actionType === "extinguishment") return SCRIPT.cancelled(before);
	return after === null ? SCRIPT.actionHeld(kind, before) : SCRIPT.actionChanged(kind, before, after);
};

/** The quiet part of the second line: what is not counted yet, and what became of a dividend. */
export const historyNote = (event: ShareEvent): string | null => {
	if (event.kind === "action") return event.state === "review" ? SCRIPT.beingChecked : null;
	if (event.kind === "trade")
		return event.charges !== null && Number(event.charges) >= 0.005
			? SCRIPT.tradeCharges(formatMoney(event.charges, { decimals: 2 }))
			: null;
	if (event.kind !== "dividend") return null;
	const parts = [
		event.counted ? null : SCRIPT.ownRecord,
		Number(event.capitalAmount) > 0 ? SCRIPT.dividendCapital(formatMoney(event.capitalAmount)) : null,
		event.state === "received"
			? SCRIPT.dividendReceived(event.receivedOn ? formatDate(event.receivedOn) : null)
			: event.state === "missing"
				? SCRIPT.dividendMissing
				: null,
	];
	return parts.filter(Boolean).join(" · ") || null;
};
