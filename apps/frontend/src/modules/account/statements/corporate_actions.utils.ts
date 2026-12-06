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

/** What it did to the holding, as the two sides of an arrow — or only what was held, while the ratio is not known. */
type ActionChange = { before: string; after: string } | { held: string };

/** "100 shares" → "200 shares"; "150 ALPHAX" → "75 BETAX"; "150 ALPHAX" → "150 ALPHAX + 30 BETAX". */
export const actionChange = (action: AccountAction): ActionChange => {
	const before = formatQuantity(action.quantityBefore);
	if (action.quantityAfter === null) return { held: ACCOUNT_ACTIONS.heldGoingIn(before) };
	const after = formatQuantity(action.quantityAfter);
	const symbol = action.share.symbol;
	if (action.counterpart && action.actionType === "merger")
		return {
			before: ACCOUNT_ACTIONS.holding(before, symbol),
			after: ACCOUNT_ACTIONS.holding(after, action.counterpart.symbol),
		};
	if (action.counterpart && action.actionType === "demerger")
		return {
			before: ACCOUNT_ACTIONS.holding(before, symbol),
			after: ACCOUNT_ACTIONS.plus(before, symbol, after, action.counterpart.symbol),
		};
	return { before: ACCOUNT_ACTIONS.shares(before), after: ACCOUNT_ACTIONS.shares(after) };
};

/** "Bonus · from 3 Jun 2024". */
export const actionHeading = (action: AccountAction): string =>
	[kindWord(action.actionType), ACCOUNT_ACTIONS.exDate(formatDate(action.exDate))].join(" · ");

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
