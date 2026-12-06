import { db } from "@backend/db/db";
import { requestContext } from "@backend/lib/request-context";
import { loadAccess } from "@backend/modules/portfolio/services/access.portfolio.service";
import { listQuestions } from "@backend/modules/questions/questions.service";
import { readOnly } from "./read.superadmin_mcp.service";

/**
 * Who is who: people, holders and accounts, and one account in full. Every
 * query names its columns, so nothing secret (sealed broker keys, tokens) is
 * ever read.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** People, holders and accounts whose name, email, phone, label, broker client id or id contains `text`. */
export const find = (text: string) =>
	readOnly(async () => {
		const t = text.trim();
		const userByText = [
			{ email: { contains: t } },
			{ name: { contains: t } },
			{ phoneNumber: { contains: t } },
		];
		const [users, persons, accounts] = await Promise.all([
			db.users
				// users.id is a uuid: comparing it with anything else is an error.
				.whereOneOf(...(UUID.test(t) ? [...userByText, { id: t }] : userByText))
				.select(
					"id",
					"name",
					"email",
					"emailVerified",
					"phoneNumber",
					"createdAt",
				)
				.order({ createdAt: "DESC" })
				.limit(50),
			db.persons
				.whereOneOf({ displayName: { contains: t } }, { id: t })
				.select("id", "displayName", "kind", "linkedUserId", "createdAt")
				.order({ createdAt: "DESC" })
				.limit(50),
			db.brokerAccounts
				.join(db.persons, "id", "broker_accounts.personId")
				.whereOneOf(
					{ label: { contains: t } },
					{ id: t },
					{ "persons.displayName": { contains: t } },
					{
						id: {
							in: db.brokerConnections
								.where({ clientId: t, disconnectedAt: null })
								.select("accountId"),
						},
					},
				)
				.select(
					"id",
					"label",
					"broker",
					"brokerName",
					"personId",
					"closedAt",
					"createdAt",
					{
						holder: "persons.displayName",
					},
				)
				.order({ createdAt: "DESC" })
				.limit(50),
		]);
		return { users, persons, accounts };
	});

/** Everything about one account: who sees it, its connection, what is in it, and its open questions as its owner sees them. */
export const account = (accountId: string) =>
	readOnly(async () => {
		const row = await db.brokerAccounts
			.join(db.persons, "id", "broker_accounts.personId")
			.select(
				"id",
				"label",
				"broker",
				"brokerName",
				"personId",
				"baseCurrency",
				"connectionMethod",
				"openedAt",
				"closedAt",
				"ledgerVersion",
				"createdByUserId",
				"createdAt",
				{ holder: "persons.displayName", holderUserId: "persons.linkedUserId" },
			)
			.findOptional(accountId);
		if (!row) return { found: false as const };

		const live = { accountId, isLive: true };
		const [grants, connections, trades, counts, batches, holdings] =
			await Promise.all([
				db.accessGrants
					.leftJoin(db.users, "id", "access_grants.userId")
					.where({ revokedAt: null })
					.whereOneOf({ accountId }, { personId: row.personId })
					.select(
						"id",
						"level",
						"accountId",
						"userId",
						"invitedEmail",
						"createdAt",
						"expiresAt",
						{
							email: "users.email",
							name: "users.name",
						},
					)
					.order("createdAt"),
				db.brokerConnections
					.where({ accountId })
					.select(
						"broker",
						"clientId",
						"apiKeyEnding",
						"appSavedAt",
						"loggedInAs",
						"tokenExpiresAt",
						"loggedInByUserId",
						"syncingSince",
						"syncProgress",
						"lastSyncAt",
						"lastSync",
						"syncedThrough",
						"disconnectedAt",
						"createdAt",
					)
					.order({ createdAt: "DESC" })
					.limit(5),
				db.trades
					.where(live)
					.select({
						trades: (q) => q.count(),
						firstTrade: (q) => q.min("tradeDate"),
						lastTrade: (q) => q.max("tradeDate"),
					})
					.take(),
				Promise.all([
					db.rawTrades.where({ ...live, isin: null }).count(),
					db.rawLedgerLines.where(live).count(),
					db.cashFlows.where({ accountId }).count(),
					db.rawShareCredits.where(live).count(),
					db.dividends.where({ accountId }).count(),
				]),
				db.importBatches
					.where({ accountId })
					.select(
						"id",
						"kind",
						"sourceTool",
						"status",
						"fileName",
						"spanFrom",
						"spanTo",
						"stats",
						"appliedAt",
						"supersededByBatchId",
						"retractionEventId",
						"createdAt",
					)
					.order({ createdAt: "DESC" })
					.limit(20),
				latestHoldings(accountId),
			]);
		const [tradesWithoutIsin, ledgerLines, cashFlows, shareCredits, dividends] =
			counts;

		return {
			found: true as const,
			account: row,
			grants: grants.map((g) => ({
				...g,
				onWhat: g.accountId ? "account" : "holder",
			})),
			connections,
			counts: {
				...trades,
				tradesWithoutIsin,
				ledgerLines,
				cashFlows,
				shareCredits,
				dividends,
			},
			recentBatches: batches,
			latestHoldings: holdings,
			questions: await questionsAsOwner(accountId, grants),
		};
	});

/** The account's newest holdings statement, line by line. */
async function latestHoldings(accountId: string) {
	const live = db.rawHoldingsSnapshots.where({ accountId, isLive: true });
	const asOf = await live.max("asOf");
	if (!asOf) return [];
	return live
		.where({ asOf })
		.select("asOf", "isin", "brokerSymbol", "quantity", "avgPrice")
		.order("brokerSymbol");
}

/** The account's questions, exactly as an owner of it is shown them. */
async function questionsAsOwner(
	accountId: string,
	grants: { level: string; userId: string | null; email: string | null }[],
) {
	const owner = grants.find((g) => g.level === "owner" && g.userId);
	if (!owner?.userId) return { asUser: null, questions: [] };
	const access = await loadAccess({ id: owner.userId, email: owner.email });
	const questions = await requestContext.run(access, () =>
		listQuestions({ accountId }),
	);
	return { asUser: owner.email ?? owner.userId, questions };
}
