import { db } from "@backend/db/db";
import { requestContext } from "@backend/lib/request-context";
import { loadAccess } from "@backend/modules/portfolio/services/access.portfolio.service";
import { logger } from "@backend/utils/logger.utils";
import { connectorFor } from "../brokers/registry.connections";
import { seal } from "../lib/secret_box";
import { TOKEN_MARGIN_MS, tokenOf } from "./store.connections.service";
import { syncAccount } from "./sync.connections.service";

// Work the server does on its own (`cron_jobs/broker_sync.cron.ts`), for
// every connected account at every broker: the evening sync and keeping
// logins alive where the broker allows it.

/** Run as the person whose login the token is, with exactly their access. */
async function asUser<T>(
	userId: string,
	work: (actor: { id: string; name: string }) => Promise<T>,
): Promise<T | null> {
	const user = await db.users
		.findOptional(userId)
		.select("id", "email", "name");
	if (!user) return null;
	const access = await loadAccess({ id: user.id, email: user.email ?? null });
	return requestContext.run(access, () =>
		work({ id: user.id, name: user.name ?? "Kosh" }),
	);
}

/** The evening sync: every connected account whose login is still good. Returns how many ran. */
export async function syncAllConnections(): Promise<number> {
	const rows = await db.brokerConnections
		.where({
			disconnectedAt: null,
			tokenExpiresAt: { gt: new Date(Date.now() + TOKEN_MARGIN_MS) },
		})
		.select("accountId", "loggedInByUserId");
	let done = 0;
	for (const row of rows) {
		if (!row.loggedInByUserId) continue;
		try {
			await asUser(row.loggedInByUserId, (actor) =>
				syncAccount({ accountId: row.accountId }, actor),
			);
			done++;
		} catch (error) {
			logger.warn(
				{ error, accountId: row.accountId },
				"Scheduled broker sync failed",
			);
		}
	}
	return done;
}

/**
 * Ask each broker for another stretch on logins that run out within the next
 * few hours, where its connector can. If the broker refuses, the login simply
 * runs out and an owner logs in again.
 */
export async function renewLogins(
	withinMs = 3 * 60 * 60 * 1000,
): Promise<number> {
	const now = Date.now();
	const rows = await db.brokerConnections.where({
		disconnectedAt: null,
		tokenExpiresAt: {
			gt: new Date(now + TOKEN_MARGIN_MS),
			lt: new Date(now + withinMs),
		},
	});
	let renewed = 0;
	for (const row of rows) {
		const renew = connectorFor(row.broker)?.renewLogin;
		const accessToken = tokenOf(row, now);
		if (!renew || !accessToken || !row.clientId) continue;
		try {
			const next = await renew({ clientId: row.clientId, accessToken });
			if (next.clientId !== row.clientId) continue;
			await db.brokerConnections.find(row.id).update({
				accessTokenSealed: seal(next.accessToken),
				tokenExpiresAt: next.expiresAt,
			});
			renewed++;
		} catch (error) {
			logger.info(
				{
					accountId: row.accountId,
					broker: row.broker,
					error: error instanceof Error ? error.message : error,
				},
				"Broker did not renew a login",
			);
		}
	}
	return renewed;
}
