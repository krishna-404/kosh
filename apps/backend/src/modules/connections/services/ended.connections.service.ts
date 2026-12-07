import { db } from "@backend/db/db";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { ownersOf } from "@backend/modules/portfolio/services/notify.portfolio.service";
import { logger } from "@backend/utils/logger.utils";
import { connectorFor } from "../brokers/registry.connections";
import { TOKEN_MARGIN_MS } from "./store.connections.service";

/**
 * A broker login that ran out and was not renewed, or that the broker
 * refused before its time: Kosh stops reading the
 * account, so its owners (only an owner can log in) are asked to give
 * permission again. Each login is told about once; logging in again starts
 * a new one. Run by the hourly cron after `renewLogins`. Returns how many
 * accounts were told about.
 */
export async function tellEndedLogins(now = Date.now()): Promise<number> {
	const rows = await db.brokerConnections
		.unscope("default")
		.where({
			disconnectedAt: null,
			// Set up, and logged in at some point (disconnect and a new key clear the end).
			apiKeySealed: { not: null },
			tokenExpiresAt: { lte: new Date(now + TOKEN_MARGIN_MS) },
			// Not told yet: a new login clears it.
			loginEndToldAt: null,
		})
		.select("id", "accountId", "broker");
	let told = 0;
	for (const row of rows) {
		try {
			const account = await db.brokerAccounts
				.unscope("default")
				.where({ id: row.accountId })
				.select("label")
				.takeOptional();
			if (!account) continue;
			const broker = connectorFor(row.broker)?.name ?? "the broker";
			await notify(await ownersOf(row.accountId), "broker_login_ended", {
				title: `Log in to ${broker} again for ${account.label}`,
				body: `${broker}’s permission for Kosh ran out, so Kosh has stopped reading this account. Log in again to keep it up to date.`,
				path: `/accounts/${row.accountId}?tab=statements`,
			});
			await db.brokerConnections
				.unscope("default")
				.find(row.id)
				.update({ loginEndToldAt: now });
			told++;
		} catch (error) {
			logger.warn(
				{ error, accountId: row.accountId },
				"Could not tell the owners a broker login ran out",
			);
		}
	}
	return told;
}
