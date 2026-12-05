import { type Connection, isConnectableBroker, type SyncResult } from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { DirectoryAccount } from "@connected-repo/zod-schemas/kosh/people.zod";

/** What the card's tag says: syncing beats everything, then whether the login still holds. */
type ConnectionTag = "syncing" | "connected" | "needs_login" | null;

export const connectionTag = (c: Pick<Connection, "state" | "syncing">): ConnectionTag =>
	c.syncing ? "syncing" : c.state === "connected" ? "connected" : c.state === "needs_login" ? "needs_login" : null;

/** A broker's rows for shares that came without a trade (bonus, split, IPO allotment, transfer in). */
const SHARE_CREDIT = "SHARE_CREDIT";

/** How many trades Kosh left out (futures and options, commodities…). */
export const skippedCount = (result: Pick<SyncResult, "skipped"> | null): number =>
	result
		? Object.entries(result.skipped).reduce((n, [segment, v]) => (segment === SHARE_CREDIT ? n : n + v), 0)
		: 0;

/** How many share credits Kosh left to corporate actions and the holdings check. */
export const creditCount = (result: Pick<SyncResult, "skipped"> | null): number =>
	result?.skipped[SHARE_CREDIT] ?? 0;

/** What a sync changed, for refreshing: anything added means the figures move. */
export const syncAdded = (result: SyncResult): number =>
	(result.trades?.added ?? 0) + (result.ledger?.added ?? 0) + (result.holdings?.added ?? 0);

/** The broker's redirect carries `?tokenId=` — sometimes after a trailing slash, sometimes with other words. */
export const tokenIdFrom = (search: string): string | null => {
	const params = new URLSearchParams(search);
	const value = params.get("tokenId") ?? params.get("tokenid") ?? params.get("token_id");
	return value?.trim() ? value.trim() : null;
};

/** Whether to offer connecting this account: an owner, a connectable broker, not logged in. */
export const canConnect = (account: Pick<DirectoryAccount, "myLevel" | "broker" | "connection">): boolean =>
	account.myLevel === "owner" && isConnectableBroker(account.broker) && account.connection !== "connected";
