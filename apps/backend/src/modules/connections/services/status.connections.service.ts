import { db } from "@backend/db/db";
import { requireAccountLevel } from "@backend/modules/portfolio/services/access.portfolio.service";
import type { Connection } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { connectorFor } from "../brokers/registry.connections";
import {
	findConnection,
	liveRow,
	redirectUrlFor,
	SYNC_STALE_MS,
	TOKEN_MARGIN_MS,
} from "./store.connections.service";

/** An account's connection as anyone who can see the account sees it. Never a secret. */
export async function getConnection(accountId: string): Promise<Connection> {
	const level = requireAccountLevel(accountId, "view");
	const account = await db.brokerAccounts.find(accountId).select("broker");
	const row = await findConnection(accountId);
	const live = liveRow(row);
	const now = Date.now();
	return {
		accountId,
		broker: account.broker,
		available: connectorFor(account.broker) !== null,
		state: !live?.apiKeySealed
			? "not_set_up"
			: live.accessTokenSealed &&
					(live.tokenExpiresAt ?? 0) > now + TOKEN_MARGIN_MS
				? "connected"
				: "needs_login",
		redirectUrl: redirectUrlFor(accountId),
		clientId: live?.clientId ?? null,
		apiKeyEnding: live?.apiKeyEnding ?? null,
		appSavedAt: live?.appSavedAt ?? null,
		loggedInAs: live?.loggedInAs ?? null,
		tokenExpiresAt: live?.tokenExpiresAt ?? null,
		syncing: !!live?.syncingSince && live.syncingSince > now - SYNC_STALE_MS,
		lastSyncAt: row?.lastSyncAt ?? null,
		lastSync: row?.lastSync ?? null,
		syncedThrough: row?.syncedThrough ?? null,
		canManage: level === "owner",
		canSync: level !== "view",
	};
}
