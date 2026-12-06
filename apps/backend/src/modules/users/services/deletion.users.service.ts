import { db } from "@backend/db/db";
import { userDeletedEventDef } from "@backend/events/events.schema";
import { tbus } from "@backend/events/tbus";
import { requestContext } from "@backend/lib/request-context";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import { logger } from "@backend/utils/logger.utils";
import {
	DELETION_GRACE_MS,
	type DeletionState,
	type SoleAccount,
} from "@connected-repo/zod-schemas/users/deletion.zod";
import { eraseAccounts } from "./erase.users.service";

/**
 * Deleting a login (ported from MyPropInfo, with Kosh's ledger in mind).
 *
 * Asking starts a grace period of `DELETION_GRACE_DAYS`; every session ends,
 * and signing in again cancels it. When it runs out the login is erased —
 * name, address, sign-ins, devices, groups — and every grant the person
 * holds ends as `account_deleted`. Accounts only they owned go with them,
 * ledger and all; whoever could see one is told. Accounts someone else also
 * owns stay as they are. The `users` row itself stays, anonymous, because
 * the ledger's history (grants, uploads) points at it.
 */

const ERASED_NAME = "Deleted user";

interface Grant {
	userId: string | null;
	level: string;
	accountId: string | null;
	personId: string | null;
}
interface Account {
	id: string;
	label: string;
	personId: string;
}

/** A grant on the account itself, or on its holder (all their accounts). */
const covers = (g: Grant, a: Account): boolean =>
	g.accountId === a.id || (g.accountId === null && g.personId === a.personId);

/**
 * Accounts this person owns and nobody else does, with everyone else's live
 * grants on them. Reads past the caller's access: it is about this person.
 */
async function soleAccountsWithGrants(
	userId: string,
): Promise<{ account: Account; holderName: string; others: Grant[] }[]> {
	const owned = await db.accessGrants
		.where({ userId, revokedAt: null, level: "owner" })
		.select("accountId", "personId");
	const accounts = await db.brokerAccounts
		.unscope("default")
		.whereOneOf(
			{ id: { in: owned.flatMap((g) => (g.accountId ? [g.accountId] : [])) } },
			{
				personId: {
					in: owned.flatMap((g) =>
						!g.accountId && g.personId ? [g.personId] : [],
					),
				},
			},
		)
		.select("id", "label", "personId");
	if (accounts.length === 0) return [];
	const personIds = [...new Set(accounts.map((a) => a.personId))];
	const [grants, holders] = await Promise.all([
		db.accessGrants
			.where({ revokedAt: null, userId: { not: userId } })
			.whereOneOf(
				{ accountId: { in: accounts.map((a) => a.id) } },
				{ accountId: null, personId: { in: personIds } },
			)
			.select("userId", "level", "accountId", "personId"),
		db.persons
			.unscope("default")
			.where({ id: { in: personIds } })
			.select("id", "displayName"),
	]);
	const holderName = new Map(holders.map((h) => [h.id, h.displayName]));
	return accounts
		.map((account) => ({
			account,
			holderName: holderName.get(account.personId) ?? "",
			others: grants.filter((g) => covers(g, account)),
		}))
		.filter(({ others }) => !others.some((g) => g.level === "owner"))
		.sort(
			(a, b) =>
				a.holderName.localeCompare(b.holderName) ||
				a.account.label.localeCompare(b.account.label),
		);
}

/** Accounts this person owns and nobody else does. */
async function soleAccountsOf(userId: string): Promise<SoleAccount[]> {
	return (await soleAccountsWithGrants(userId)).map(
		({ account, holderName, others }) => ({
			id: account.id,
			label: account.label,
			holderName,
			others: new Set(others.map((g) => g.userId)).size,
		}),
	);
}

export async function deletionState(userId: string): Promise<DeletionState> {
	const user = await db.users.find(userId).select("deletionRequestedAt");
	const requestedAt = user.deletionRequestedAt;
	return {
		requestedAt,
		purgeAt: requestedAt === null ? null : requestedAt + DELETION_GRACE_MS,
		soleAccounts: await soleAccountsOf(userId),
	};
}

/** Start the grace period and end every session and push: the next sign-in is a deliberate return. */
export async function requestDeletion(userId: string): Promise<void> {
	await db.$transaction(async () => {
		const now = Date.now();
		await db.users.find(userId).update({ deletionRequestedAt: now });
		await db.sessions.where({ userId }).delete();
		// Signed out everywhere, so no pushes either; signing in turns them back on.
		await db.devices
			.where({ userId, pushOffAt: null })
			.update({ pushOffAt: now, pushOffReason: "deletion_requested" });
	});
}

/** Called on every new session: signing in is changing one's mind. */
export async function cancelDeletionOnSignIn(userId: string): Promise<void> {
	const updated = await db.users
		.where({ id: userId, deletedAt: null, deletionRequestedAt: { not: null } })
		.update({ deletionRequestedAt: null });
	if (updated > 0) logger.info({ userId }, "Signing in cancelled a deletion");
}

/**
 * Carry out a deletion: erase the login and the accounts only it owned.
 * Whoever could see one of those accounts is told it is gone.
 */
export async function purgeUser(userId: string): Promise<{ accounts: number }> {
	return requestContext.exit(async () => {
		const user = await db.users.find(userId).select("name", "deletedAt");
		if (user.deletedAt !== null) return { accounts: 0 };
		const sole = await soleAccountsWithGrants(userId);
		const soleIds = sole.map(({ account }) => account.id);
		// Told after the fact, from what was there before.
		const told = sole.flatMap(({ account, others }) =>
			[...new Set(others.flatMap((g) => (g.userId ? [g.userId] : [])))].map(
				(id) => ({
					userId: id,
					label: account.label,
				}),
			),
		);
		const mine = await db.accessGrants
			.where({ userId, revokedAt: null })
			.select("accountId", "personId");
		// Everyone who shares an account or a holder with this person.
		const touched = await db.accessGrants
			.where({ revokedAt: null, userId: { not: userId } })
			.whereOneOf(
				{
					accountId: {
						in: mine.flatMap((g) => (g.accountId ? [g.accountId] : [])),
					},
				},
				{
					personId: {
						in: mine.flatMap((g) => (g.personId ? [g.personId] : [])),
					},
				},
			)
			.distinct()
			.pluck("userId");
		const holderIds = [
			...new Set([
				...sole.map(({ account }) => account.personId),
				...mine.flatMap((g) => (g.personId ? [g.personId] : [])),
			]),
		];

		await db.$transaction(async () => {
			await eraseAccounts(soleIds);
			const now = Date.now();
			await db.accessGrants.where({ userId, revokedAt: null }).update({
				revokedAt: now,
				endReason: "account_deleted",
				revokedByUserId: userId,
			});
			// Holders this person kept that no longer have an account or anyone else
			// looking after them go too (their ended grants go with them).
			const persons = db.persons.unscope("default");
			await persons
				.where({ id: { in: holderIds } })
				.whereNotExists(
					db.brokerAccounts.unscope("default"),
					"broker_accounts.personId",
					"persons.id",
				)
				.whereNotExists(
					db.accessGrants.where({ revokedAt: null }),
					"access_grants.personId",
					"persons.id",
				)
				.delete();
			await persons
				.where({ linkedUserId: userId })
				.update({ linkedUserId: null });
			await db.sessions.where({ userId }).delete();
			await db.accounts.where({ userId }).delete();
			await db.devices.where({ userId }).delete();
			await db.accountGroups.where({ userId }).delete();
			const erased = await db.users.find(userId).select("email");
			if (erased.email)
				await db.verifications.where({ identifier: erased.email }).delete();
			await db.users.find(userId).update({
				name: ERASED_NAME,
				email: null,
				emailVerified: false,
				phoneNumber: null,
				phoneNumberVerified: false,
				image: null,
				asks: null,
				notificationPrefs: null,
				deletedAt: now,
			});
			// Their Novu subscriber goes too (user_deleted.notifications.user.ts).
			await tbus.publish(userDeletedEventDef.from({ userId }));
		});

		const byPerson = new Map<string, string[]>();
		for (const row of told)
			byPerson.set(row.userId, [
				...(byPerson.get(row.userId) ?? []),
				row.label,
			]);
		const who = user.name.split(/\s+/)[0] || "Someone";
		for (const [personId, labels] of byPerson) {
			const what =
				labels.length === 1 ? labels[0] : `${labels.length} accounts`;
			void notify([personId], "access_changed", {
				title: `${what} is no longer in Kosh`,
				body: `${who} deleted their Kosh login, and ${labels.length === 1 ? "it" : "they"} went with it.`,
				path: "/shared",
			});
		}
		const everyone = [
			...new Set([
				...touched.flatMap((id) => (id ? [id] : [])),
				...byPerson.keys(),
			]),
		];
		if (everyone.length > 0)
			announceQuietly({ type: "access", userIds: everyone });
		logger.info({ userId, accounts: soleIds.length }, "Deleted a login");
		return { accounts: soleIds.length };
	});
}

/** Every deletion whose grace has run out. */
export async function purgeDueDeletions(
	now = Date.now(),
): Promise<{ users: number; failures: number }> {
	const due = await db.users
		.where({
			deletedAt: null,
			deletionRequestedAt: { lte: new Date(now - DELETION_GRACE_MS) },
		})
		.pluck("id");
	let failures = 0;
	for (const userId of due) {
		try {
			await purgeUser(userId);
		} catch (error) {
			failures += 1;
			logger.error({ err: error, userId }, "Could not delete a login");
		}
	}
	return { users: due.length, failures };
}
