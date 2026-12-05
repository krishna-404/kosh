import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { ORPCError } from "@orpc/server";
import type { Selectable } from "orchid-orm";
import {
	type BrokerApp,
	type BrokerConnector,
	BrokerError,
} from "../brokers/broker.connector";
import { connectorFor } from "../brokers/registry.connections";
import { open } from "../lib/secret_box";
import type { BrokerConnectionTable } from "../tables/broker_connections.table";

// Reading a connection row and what it holds: the account's connector, the
// unsealed app and token, and the words for a broker's refusal. Shared by
// the setup, login, sync and scheduled services; nothing here decides access.

/** A login started more than this long ago is not finished. */
export const LOGIN_WINDOW_MS = 30 * 60 * 1000;
/** A sync marked running for longer than this has died; another may start. */
export const SYNC_STALE_MS = 15 * 60 * 1000;
/** Don't start a sync on a token about to run out. */
export const TOKEN_MARGIN_MS = 2 * 60 * 1000;

/** Where the broker sends the browser back after a login. One address for every broker. */
export const redirectUrlFor = (accountId: string) =>
	`${env.WEBAPP_URL.replace(/\/+$/, "")}/accounts/${accountId}/connect`;

export type ConnectionRow = Selectable<BrokerConnectionTable>;

export async function findConnection(
	accountId: string,
): Promise<ConnectionRow | undefined> {
	return await db.brokerConnections.findByOptional({ accountId });
}

/** The account, and the connector for its broker — or a 400 when its broker can't be connected. */
export async function connectableAccount(accountId: string) {
	const account = await db.brokerAccounts
		.find(accountId)
		.select("id", "broker", "openedAt");
	const connector = connectorFor(account.broker);
	if (!connector)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message:
				"Kosh can’t connect to this account’s broker yet. Upload its statements instead.",
		});
	return { account, connector };
}

/** A connection that has not been disconnected. */
export const liveRow = (
	row: ConnectionRow | undefined,
): ConnectionRow | null => (row && !row.disconnectedAt ? row : null);

export const appOf = (row: ConnectionRow): BrokerApp | null =>
	row.clientId && row.apiKeySealed && row.apiSecretSealed
		? {
				clientId: row.clientId,
				apiKey: open(row.apiKeySealed),
				apiSecret: open(row.apiSecretSealed),
			}
		: null;

export const tokenOf = (row: ConnectionRow, now = Date.now()): string | null =>
	row.accessTokenSealed &&
	row.tokenExpiresAt &&
	row.tokenExpiresAt > now + TOKEN_MARGIN_MS
		? open(row.accessTokenSealed)
		: null;

/** The live connection and its app, or a 400 saying to add the key first. */
export async function requireApp(
	accountId: string,
	connector: BrokerConnector,
) {
	const row = liveRow(await findConnection(accountId));
	const app = row ? appOf(row) : null;
	if (!row || !app)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: `Add your ${connector.name} API key first.`,
		});
	return { row, app };
}

/** A broker's refusal, as the person should hear it. */
export const brokerProblem = (connector: BrokerConnector, error: BrokerError) =>
	new ORPCError("BAD_REQUEST", {
		status: 400,
		message: error.login
			? `${connector.name} refused: ${error.message}`
			: error.message,
		data: { code: error.login ? "broker_login" : "broker_error" },
	});

/** Run a broker call, turning its refusal into words. */
export async function askBroker<T>(
	connector: BrokerConnector,
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (error instanceof BrokerError) throw brokerProblem(connector, error);
		throw error;
	}
}
