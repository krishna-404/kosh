import { db } from "@backend/db/db";
import { requireAccountLevel } from "@backend/modules/portfolio/services/access.portfolio.service";
import type {
	Connection,
	ConnectionState,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { connectorFor } from "../brokers/registry.connections";
import {
	type ConnectionRow,
	findConnection,
	liveRow,
	redirectUrlFor,
	SYNC_STALE_MS,
	TOKEN_MARGIN_MS,
} from "./store.connections.service";

type StateFields = Pick<
	ConnectionRow,
	"apiKeySealed" | "accessTokenSealed" | "tokenExpiresAt"
>;

/** Where a connection stands: no key yet, a key but no good login, or logged in. */
const stateOf = (
	live: StateFields | null,
	now = Date.now(),
): ConnectionState =>
	!live?.apiKeySealed
		? "not_set_up"
		: live.accessTokenSealed &&
				(live.tokenExpiresAt ?? 0) > now + TOKEN_MARGIN_MS
			? "connected"
			: "needs_login";

/**
 * Each account's connection state, for lists. Accounts whose broker can't be
 * connected are left out. The caller has already limited the accounts to
 * ones the person can see (the table's scope applies too).
 */
export async function connectionStates(
	accounts: { id: string; broker: string }[],
): Promise<Map<string, ConnectionState>> {
	const connectable = accounts.filter((a) => connectorFor(a.broker) !== null);
	if (connectable.length === 0) return new Map();
	const rows = await db.brokerConnections
		.where({
			accountId: { in: connectable.map((a) => a.id) },
			disconnectedAt: null,
		})
		.select("accountId", "apiKeySealed", "accessTokenSealed", "tokenExpiresAt");
	const byAccount = new Map(rows.map((r) => [r.accountId, r]));
	return new Map(
		connectable.map((a) => [a.id, stateOf(byAccount.get(a.id) ?? null)]),
	);
}

/** An account's connection as anyone who can see the account sees it. Never a secret. */
export async function getConnection(accountId: string): Promise<Connection> {
	const level = requireAccountLevel(accountId, "view");
	const account = await db.brokerAccounts.find(accountId).select("broker");
	const row = await findConnection(accountId);
	const live = liveRow(row);
	const now = Date.now();
	const syncing =
		!!live?.syncingSince && live.syncingSince > now - SYNC_STALE_MS;
	return {
		accountId,
		broker: account.broker,
		available: connectorFor(account.broker) !== null,
		state: stateOf(live, now),
		redirectUrl: redirectUrlFor(accountId),
		clientId: live?.clientId ?? null,
		apiKeyEnding: live?.apiKeyEnding ?? null,
		appSavedAt: live?.appSavedAt ?? null,
		loggedInAs: live?.loggedInAs ?? null,
		tokenExpiresAt: live?.tokenExpiresAt ?? null,
		syncing,
		progress: syncing ? (live?.syncProgress ?? null) : null,
		lastSyncAt: row?.lastSyncAt ?? null,
		lastSync: row?.lastSync ?? null,
		syncedThrough: row?.syncedThrough ?? null,
		canManage: level === "owner",
		canSync: level !== "view",
	};
}
