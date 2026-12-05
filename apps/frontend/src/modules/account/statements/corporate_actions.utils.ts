import { formatDate } from "@connected-repo/ui-mui/format/date";
import {
	type AccountAction,
	CONFIRMATION_SOURCES,
	type ConfirmationSource,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import {
	ACCOUNT_ACTIONS,
	kindWord,
	NSE_PRICES_AFTER_FEED,
	SOURCE_IN_WORDS,
} from "@frontend/copy/corporate_actions.copy";
import { formatQuantity, listWords } from "./statements.utils";

/**
 * How a split, bonus or merger reads on an account's Statements tab — the
 * account only looks; Kosh's team decides. Unit tested in
 * `corporate_actions.utils.test.ts`.
 */

/** What it did to the holding: "100 → 200 shares", "150 ALPHAX → 75 BETAX". */
export const actionChange = (action: AccountAction): string => {
	const before = formatQuantity(action.quantityBefore);
	if (action.quantityAfter === null) return ACCOUNT_ACTIONS.heldGoingIn(before);
	const after = formatQuantity(action.quantityAfter);
	if (action.counterpart && action.actionType === "merger")
		return ACCOUNT_ACTIONS.becomes(before, action.share.symbol, after, action.counterpart.symbol);
	if (action.counterpart && action.actionType === "demerger")
		return ACCOUNT_ACTIONS.plus(before, action.share.symbol, after, action.counterpart.symbol);
	return ACCOUNT_ACTIONS.shares(before, after);
};

/** "Bonus · ex 3 Jun 2024 · 100 → 200 shares". */
export const actionLine = (action: AccountAction): string =>
	[
		kindWord(action.actionType),
		ACCOUNT_ACTIONS.exDate(formatDate(action.exDate)),
		actionChange(action),
	].join(" · ");

/**
 * Where it was confirmed, in the order the market's sources come first:
 * "Confirmed by NSE’s announcement and its prices". Null when nothing is listed.
 */
export const sourcesWords = (sources: readonly ConfirmationSource[]): string | null => {
	const ordered = CONFIRMATION_SOURCES.filter((source) => sources.includes(source));
	if (ordered.length === 0) return null;
	const named = ordered.map((source) =>
		source === "nse_prices" && ordered.includes("nse_feed")
			? NSE_PRICES_AFTER_FEED
			: SOURCE_IN_WORDS[source],
	);
	return ACCOUNT_ACTIONS.confirmedBy(listWords(named));
};
