import type { DhanConnection, SyncResult } from "@connected-repo/zod-schemas/kosh/connections.zod";

/** What the card's tag says: syncing beats everything, then whether the login still holds. */
export type DhanTag = "syncing" | "connected" | "needs_login" | null;

export const dhanTag = (c: Pick<DhanConnection, "state" | "syncing">): DhanTag =>
	c.syncing ? "syncing" : c.state === "connected" ? "connected" : c.state === "needs_login" ? "needs_login" : null;

/** How many fills Kosh left out (futures, options, commodities…). */
export const skippedCount = (result: Pick<SyncResult, "skipped"> | null): number =>
	result ? Object.values(result.skipped).reduce((n, v) => n + v, 0) : 0;

/** What a sync changed, for refreshing: anything added means the figures move. */
export const syncAdded = (result: SyncResult): number =>
	(result.trades?.added ?? 0) + (result.ledger?.added ?? 0) + (result.holdings?.added ?? 0);

/** Dhan's redirect carries `?tokenId=` — sometimes after a trailing slash, sometimes with other words. */
export const tokenIdFrom = (search: string): string | null => {
	const params = new URLSearchParams(search);
	const value = params.get("tokenId") ?? params.get("tokenid") ?? params.get("token_id");
	return value?.trim() ? value.trim() : null;
};
