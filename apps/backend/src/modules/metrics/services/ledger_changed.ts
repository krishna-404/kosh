import { env } from "@backend/configs/env.config";
import { settleDividends } from "@backend/modules/dividends/services/dividends.service";
import { requestMarketSync } from "@backend/modules/market-data/services/sync.market.service";
import { announce } from "@backend/modules/realtime/services/realtime.service";
import { bumpLedger } from "./series.metrics.service";

/** Prices are fetched everywhere except in tests, unless the setting says otherwise. */
export const marketSyncEnabled = (): boolean =>
	env.MARKET_DATA_SYNC ?? env.NODE_ENV !== "test";

/**
 * Called inside the transaction of anything that changes an account's
 * ledger — an upload, an undo, an answer. Marks what was derived from it as
 * stale, and makes sure prices are on their way for anything newly held.
 */
export async function onLedgerChanged(accountId: string): Promise<void> {
	await bumpLedger(accountId);
	// Dividends due on what it holds. Splits, bonuses and mergers need no
	// settling: they are decided centrally and read when holdings are worked out.
	await settleDividends(accountId);
	// Everyone who can see this account reads it again — told on commit, never if it rolls back.
	await announce({ type: "ledger", accountId });
	// Only a request for one: the sync itself is started by a timer that lives
	// outside this request and its transaction (see `requestMarketSync`), and
	// by then this change has been committed and the new instruments are visible.
	if (marketSyncEnabled()) requestMarketSync();
}
