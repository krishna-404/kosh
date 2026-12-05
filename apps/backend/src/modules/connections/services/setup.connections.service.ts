import { db } from "@backend/db/db";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import {
	type AppSave,
	appSaveForBrokerZod,
	type ConnectableBroker,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { ORPCError } from "@orpc/server";
import type { BrokerConnector } from "../brokers/broker.connector";
import { seal } from "../lib/secret_box";
import {
	connectableAccount,
	findConnection,
} from "./store.connections.service";

// Saving and forgetting the holder's API app (owners only: the key could
// trade on the holder's behalf, even though Kosh only reads).

/**
 * One broker client feeds one Kosh account. The same client connected to two
 * accounts would bring every trade in twice, so the second is refused.
 * Checked across all accounts (unscoped): the other may be one this person
 * can't see. Only connections that have logged in count, so an abandoned
 * setup doesn't block anyone.
 */
export async function refuseClientElsewhere(
	connector: BrokerConnector,
	clientId: string,
	accountId: string,
): Promise<void> {
	const other = await db.brokerConnections
		.unscope("default")
		.where({
			broker: connector.broker,
			clientId,
			disconnectedAt: null,
			loggedInByUserId: { not: null },
		})
		.whereNot({ accountId })
		.exists();
	if (other)
		throw new ORPCError("CONFLICT", {
			status: 409,
			message: `${connector.name} client ${clientId} is already connected to another account in Kosh. Disconnect it there first — the same ${connector.name} account connected twice would bring everything in twice.`,
			data: { code: "client_elsewhere" },
		});
}

function checkClientId(broker: ConnectableBroker, input: AppSave): void {
	const checked = appSaveForBrokerZod(broker).safeParse(input);
	if (!checked.success)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: checked.error.issues[0]?.message ?? "Check the client ID.",
		});
}

/** Keep the holder's API key and secret, sealed. Replacing them ends the current login. */
export async function saveApp(input: AppSave): Promise<void> {
	requireAccountLevel(input.accountId, "owner");
	const { userId } = requireAccess();
	const { connector } = await connectableAccount(input.accountId);
	checkClientId(connector.broker, input);
	await refuseClientElsewhere(connector, input.clientId, input.accountId);
	const values = {
		clientId: input.clientId,
		apiKeySealed: seal(input.apiKey),
		apiSecretSealed: seal(input.apiSecret),
		apiKeyEnding: input.apiKey.slice(-4),
		appSavedAt: Date.now(),
		appSavedByUserId: userId,
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		accessTokenSealed: null,
		tokenExpiresAt: null,
		loggedInAs: null,
		loggedInByUserId: null,
		disconnectedAt: null,
	};
	const row = await findConnection(input.accountId);
	if (row)
		await db.brokerConnections
			.find(row.id)
			.update({ broker: connector.broker, ...values });
	else
		await db.brokerConnections.create({
			accountId: input.accountId,
			broker: connector.broker,
			...values,
		});
}

/** Forget the key, secret and login. What was already brought in stays (undo it like any upload). */
export async function disconnect(accountId: string): Promise<void> {
	requireAccountLevel(accountId, "owner");
	const row = await findConnection(accountId);
	if (!row) return;
	await db.brokerConnections.find(row.id).update({
		apiKeySealed: null,
		apiSecretSealed: null,
		accessTokenSealed: null,
		tokenExpiresAt: null,
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		syncingSince: null,
		disconnectedAt: Date.now(),
	});
}
