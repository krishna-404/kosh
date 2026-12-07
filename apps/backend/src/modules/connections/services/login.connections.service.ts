import { db } from "@backend/db/db";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import { ORPCError } from "@orpc/server";
import { seal } from "../lib/secret_box";
import { refuseClientElsewhere } from "./setup.connections.service";
import {
	askBroker,
	connectableAccount,
	LOGIN_WINDOW_MS,
	requireApp,
} from "./store.connections.service";

// Logging in to the broker (owners only): start a consent and send the
// browser to the broker; finish it when the browser comes back.

/** Start a login: the broker makes a consent, and the browser is sent to it to log in. */
export async function startLogin(
	accountId: string,
): Promise<{ loginUrl: string }> {
	requireAccountLevel(accountId, "owner");
	const { userId } = requireAccess();
	const { connector } = await connectableAccount(accountId);
	const { row, app } = await requireApp(accountId, connector);
	const { consentId, loginUrl } = await askBroker(connector, () =>
		connector.startLogin(app),
	);
	await db.brokerConnections.find(row.id).update({
		consentId,
		consentStartedAt: Date.now(),
		consentByUserId: userId,
	});
	return { loginUrl };
}

/**
 * The broker sent the browser back with a tokenId. Only the owner who started
 * this login, within half an hour, can finish it; and the login must be the
 * client the key was saved for — so nobody can attach their own broker login
 * to someone else's account, or the other way round.
 */
export async function finishLogin(input: {
	accountId: string;
	tokenId: string;
}) {
	requireAccountLevel(input.accountId, "owner");
	const { userId } = requireAccess();
	const { connector } = await connectableAccount(input.accountId);
	const { row, app } = await requireApp(input.accountId, connector);
	if (
		!row.consentId ||
		row.consentByUserId !== userId ||
		(row.consentStartedAt ?? 0) < Date.now() - LOGIN_WINDOW_MS
	)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: `This ${connector.name} login has run out or was started by someone else. Start it again from the account.`,
			data: { code: "login_expired" },
		});
	const token = await askBroker(connector, () =>
		connector.finishLogin(app, input.tokenId),
	);
	if (token.clientId !== app.clientId)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: `You logged in to ${connector.name} as client ${token.clientId}, but this account is set up for client ${app.clientId}. Log in with the right ${connector.name} account.`,
			data: { code: "wrong_client" },
		});
	await refuseClientElsewhere(connector, token.clientId, input.accountId);
	await db.brokerConnections.find(row.id).update({
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		accessTokenSealed: seal(token.accessToken),
		tokenExpiresAt: token.expiresAt,
		loggedInAs: token.name,
		loggedInByUserId: userId,
		loginEndToldAt: null,
	});
	return { loggedInAs: token.name, tokenExpiresAt: token.expiresAt };
}
