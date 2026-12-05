import { db } from "@backend/db/db";
import { userDeletedEventDef } from "@backend/events/events.schema";
import { tbus } from "@backend/events/tbus";
import { requestContext } from "@backend/lib/request-context";
import { bumpLedger } from "@backend/modules/metrics/services/series.metrics.service";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import { logger } from "@backend/utils/logger.utils";
import {
	DELETION_GRACE_MS,
	type DeletionState,
	type SoleAccount,
} from "@connected-repo/zod-schemas/users/deletion.zod";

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

/** Accounts this person owns and nobody else does. */
async function soleAccountsOf(userId: string): Promise<SoleAccount[]> {
	const { rows } = await db.$query<{
		id: string;
		label: string;
		holder_name: string;
		others: string;
	}>`
		WITH live AS (
			SELECT g.user_id, g.level, a.id AS account_id
			FROM access_grants g
			JOIN broker_accounts a ON a.id = g.account_id OR (g.account_id IS NULL AND a.person_id = g.person_id)
			WHERE g.revoked_at IS NULL AND g.user_id IS NOT NULL
		)
		SELECT a.id, a.label, p.display_name AS holder_name,
			(SELECT count(DISTINCT o.user_id) FROM live o WHERE o.account_id = a.id AND o.user_id <> ${userId}) AS others
		FROM broker_accounts a
		JOIN persons p ON p.id = a.person_id
		WHERE EXISTS (SELECT 1 FROM live m WHERE m.account_id = a.id AND m.user_id = ${userId} AND m.level = 'owner')
			AND NOT EXISTS (SELECT 1 FROM live o WHERE o.account_id = a.id AND o.user_id <> ${userId} AND o.level = 'owner')
		ORDER BY p.display_name, a.label`;
	return rows.map((row) => ({
		id: row.id,
		label: row.label,
		holderName: row.holder_name,
		others: Number(row.others),
	}));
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
 * Remove accounts and everything recorded against them. The ledger's tables
 * refuse deletes while anything points at a row, so rows go from the leaves
 * in; links from these rows to each other are cleared first.
 */
async function eraseAccounts(accountIds: string[]): Promise<void> {
	if (accountIds.length === 0) return;
	const ids = accountIds;
	// A transfer can pair a flow here with one in an account that stays.
	const paired = await db.$query<{ account_id: string }>`
		SELECT DISTINCT o.account_id FROM cash_flows o
		JOIN cash_flows f ON o.transfer_pair_id = f.id OR f.transfer_pair_id = o.id
		WHERE f.account_id = ANY(${ids}) AND NOT (o.account_id = ANY(${ids}))
		UNION
		SELECT DISTINCT CASE WHEN t.in_account_id = ANY(${ids}) THEN t.out_account_id ELSE t.in_account_id END
		FROM transfer_links t
		WHERE (t.in_account_id = ANY(${ids})) <> (t.out_account_id = ANY(${ids}))`;
	const files = await db.$query<{ file_id: string }>`
		SELECT DISTINCT file_id FROM import_batches WHERE account_id = ANY(${ids}) AND file_id IS NOT NULL`;

	await db.$query`DELETE FROM transfer_links WHERE in_account_id = ANY(${ids}) OR out_account_id = ANY(${ids})`;
	await db.$query`
		UPDATE cash_flows SET transfer_pair_id = NULL
		WHERE transfer_pair_id IN (SELECT id FROM cash_flows WHERE account_id = ANY(${ids}))
			OR account_id = ANY(${ids})`;
	await db.$query`UPDATE events SET retracts_event_id = NULL, superseded_by_event_id = NULL WHERE account_id = ANY(${ids})`;
	await db.$query`UPDATE import_batches SET superseded_by_batch_id = NULL, retraction_event_id = NULL WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM corporate_action_applications WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM dividends WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM fee_payments WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM fee_arrangements WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM trade_charge_units WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM trades WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM cash_flows WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM raw_trades WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM raw_ledger_lines WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM raw_holdings_snapshots WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM import_batches WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM events WHERE account_id = ANY(${ids})`;
	await db.$query`DELETE FROM import_files WHERE account_id = ANY(${ids})`;
	// A broker API link holds sealed credentials: it goes before the account.
	await db.$query`DELETE FROM broker_connections WHERE account_id = ANY(${ids})`;
	// Grants, group memberships and account-level corporate actions go with the account (CASCADE).
	await db.$query`DELETE FROM broker_accounts WHERE id = ANY(${ids})`;
	const fileIds = files.rows.map((row) => row.file_id);
	if (fileIds.length > 0)
		await db.$query`
			DELETE FROM files WHERE id = ANY(${fileIds})
				AND NOT EXISTS (SELECT 1 FROM import_batches b WHERE b.file_id = files.id)`;
	for (const accountId of paired.rows.map((row) => row.account_id)) {
		if (accountId) await bumpLedger(accountId);
	}
}

/**
 * Carry out a deletion: erase the login and the accounts only it owned.
 * Whoever could see one of those accounts is told it is gone.
 */
export async function purgeUser(userId: string): Promise<{ accounts: number }> {
	return requestContext.exit(async () => {
		const user = await db.users.find(userId).select("name", "deletedAt");
		if (user.deletedAt !== null) return { accounts: 0 };
		const sole = await soleAccountsOf(userId);
		const soleIds = sole.map((account) => account.id);
		// Told after the fact, from what was there before.
		const told = soleIds.length
			? await db.$query<{ user_id: string; label: string }>`
				SELECT DISTINCT g.user_id, a.label FROM access_grants g
				JOIN broker_accounts a ON a.id = g.account_id OR (g.account_id IS NULL AND a.person_id = g.person_id)
				WHERE g.revoked_at IS NULL AND g.user_id IS NOT NULL AND g.user_id <> ${userId}
					AND a.id = ANY(${soleIds})`
			: { rows: [] };
		const touched = await db.$query<{ user_id: string }>`
			SELECT DISTINCT o.user_id FROM access_grants m
			JOIN access_grants o ON (o.account_id = m.account_id OR o.person_id = m.person_id)
			WHERE m.user_id = ${userId} AND m.revoked_at IS NULL AND o.revoked_at IS NULL
				AND o.user_id IS NOT NULL AND o.user_id <> ${userId}`;

		const holders = await db.$query<{ id: string }>`
			SELECT person_id AS id FROM broker_accounts WHERE id = ANY(${soleIds})
			UNION SELECT person_id FROM access_grants
			WHERE user_id = ${userId} AND revoked_at IS NULL AND person_id IS NOT NULL`;
		const holderIds = holders.rows.map((row) => row.id);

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
			await db.$query`
				DELETE FROM persons p
				WHERE p.id = ANY(${holderIds})
					AND NOT EXISTS (SELECT 1 FROM broker_accounts a WHERE a.person_id = p.id)
					AND NOT EXISTS (SELECT 1 FROM access_grants g WHERE g.person_id = p.id AND g.revoked_at IS NULL)`;
			await db.$query`UPDATE persons SET linked_user_id = NULL WHERE linked_user_id = ${userId}`;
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
		for (const row of told.rows)
			byPerson.set(row.user_id, [
				...(byPerson.get(row.user_id) ?? []),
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
				...touched.rows.map((row) => row.user_id),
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
