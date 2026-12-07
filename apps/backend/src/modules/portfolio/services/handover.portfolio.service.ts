import { db } from "@backend/db/db";
import type {
	Handover,
	HandoverEnd,
	HandoverOffer,
} from "@connected-repo/zod-schemas/kosh/handover.zod";
import { ORPCError } from "@orpc/server";
import {
	type AccessTarget,
	endGrant,
	requireAccess,
	requireOwnerOf,
	targetWhere,
	toTarget,
	usersById,
} from "./access.portfolio.service";

// Handing an account, or all of a holder's accounts, to someone who uses
// Kosh, in one step they agree to. The owner offers; the person it is for
// accepts or declines. On acceptance, in one transaction, they become a
// settled owner (no second confirm: an owner is the one asking) and the
// giver's own owner grant ends as `handed_over` — replaced by View if they
// chose to keep it. Nobody else's access changes. An offer lasts 14 days.

const OFFER_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const refuse = (status: 400 | 404 | 409, message: string, code: string) =>
	new ORPCError(
		status === 400 ? "BAD_REQUEST" : status === 404 ? "NOT_FOUND" : "CONFLICT",
		{
			status,
			message,
			data: { code },
		},
	);

/** The giver's own owner grant on exactly this target: the one a hand-over ends. */
async function ownGrantOn(userId: string, target: AccessTarget) {
	return db.accessGrants
		.where({
			revokedAt: null,
			userId,
			level: "owner",
			needsConfirmation: false,
			...targetWhere(target),
		})
		.select("id")
		.takeOptional();
}

const targetOfRow = (row: {
	accountId: string | null;
	personId: string | null;
}): AccessTarget =>
	toTarget({
		accountId: row.accountId ?? undefined,
		personId: row.personId ?? undefined,
	});

async function endOffer(id: string, reason: HandoverEnd): Promise<boolean> {
	const ended = await db.handovers
		.where({ id, endedAt: null })
		.update({ endedAt: Date.now(), endReason: reason });
	return ended > 0;
}

/**
 * Offer `target` to the login with `email`. Owners only, and only on what
 * they own directly: an account owned through all of its holder's accounts
 * is handed over with the holder. A newer offer replaces the giver's last
 * one on the same target.
 */
export async function offerHandover(
	input: HandoverOffer,
): Promise<{ handoverId: string; toUserId: string }> {
	const target = toTarget(input.target);
	requireOwnerOf(target);
	const { userId: me } = requireAccess();
	if (!(await ownGrantOn(me, target)))
		throw refuse(
			409,
			"You own this through all of this person's accounts. Hand over the person instead.",
			"THROUGH_HOLDER",
		);
	const email = input.email.trim().toLowerCase();
	const to = await db.users
		.where({ emailVerified: true, deletionRequestedAt: null })
		.where((q) =>
			q
				.fn("lower", ["email"])
				.type((t) => t.text())
				.equals(email),
		)
		.select("id")
		.takeOptional();
	if (!to)
		throw refuse(
			400,
			"Nobody uses Kosh with that address yet. Share it with them first, and hand it over once they have signed in.",
			"NOT_ON_KOSH",
		);
	if (to.id === me) throw refuse(400, "That's you.", "SELF");
	if (await ownGrantOn(to.id, target))
		throw refuse(
			409,
			"They are an owner already. To step off, leave it instead.",
			"ALREADY_OWNER",
		);

	const now = Date.now();
	const id = await db.$transaction(async () => {
		const earlier = await db.handovers
			.where({ fromUserId: me, endedAt: null, ...targetWhere(target) })
			.pluck("id");
		for (const old of earlier) await endOffer(old, "replaced");
		const row = await db.handovers.create({
			...targetWhere(target),
			fromUserId: me,
			toUserId: to.id,
			keepView: input.keepView,
			expiresAt: now + OFFER_TTL_MS,
		});
		return row.id;
	});
	return { handoverId: id, toUserId: to.id };
}

/** Open offers to the caller, and from them. */
export async function listHandovers(): Promise<Handover[]> {
	const { userId: me } = requireAccess();
	const now = Date.now();
	const rows = await db.handovers
		.where({ endedAt: null, expiresAt: { gt: new Date(now) } })
		.where((q) => q.where({ toUserId: me }).orWhere({ fromUserId: me }))
		.order({ createdAt: "DESC" })
		.select(
			"id",
			"personId",
			"accountId",
			"fromUserId",
			"toUserId",
			"keepView",
			"createdAt",
			"expiresAt",
		);
	if (rows.length === 0) return [];
	const users = await usersById(
		rows.flatMap((r) => [r.fromUserId, r.toUserId]),
	);
	// The person it is offered to may not see it yet: its name is the giver's to show them.
	const accountIds = rows.flatMap((r) => (r.accountId ? [r.accountId] : []));
	const personIds = rows.flatMap((r) => (r.personId ? [r.personId] : []));
	const accounts = new Map(
		accountIds.length === 0
			? []
			: (
					await db.brokerAccounts
						.unscope("default")
						.where({ id: { in: accountIds } })
						.select("id", "label")
				).map((a) => [a.id, a.label]),
	);
	const persons = new Map(
		personIds.length === 0
			? []
			: (
					await db.persons
						.unscope("default")
						.where({ id: { in: personIds } })
						.select("id", "displayName")
				).map((p) => [p.id, p.displayName]),
	);
	return rows.map((r) => {
		const from = users.get(r.fromUserId);
		const to = users.get(r.toUserId);
		return {
			id: r.id,
			direction: r.toUserId === me ? ("in" as const) : ("out" as const),
			target: r.accountId
				? {
						kind: "account" as const,
						id: r.accountId,
						label: accounts.get(r.accountId) ?? "An account",
					}
				: {
						kind: "holder" as const,
						id: r.personId as string,
						label: persons.get(r.personId as string) ?? "Someone",
					},
			from: {
				userId: r.fromUserId,
				name: from?.name || from?.email || "Someone",
			},
			to: {
				userId: r.toUserId,
				name: to?.name || to?.email || "Someone",
				email: to?.email ?? "",
			},
			keepView: r.keepView,
			createdAt: r.createdAt,
			expiresAt: r.expiresAt,
		};
	});
}

async function openOffer(id: string) {
	const row = await db.handovers
		.where({ id, endedAt: null, expiresAt: { gt: new Date() } })
		.select("id", "personId", "accountId", "fromUserId", "toUserId", "keepView")
		.takeOptional();
	if (!row) throw refuse(404, "This hand-over is no longer open.", "NOT_OPEN");
	return row;
}

export interface HandoverResult {
	fromUserId: string;
	toUserId: string;
	accountId: string | null;
	personId: string | null;
	keepView: boolean;
}

/** The person it was offered to takes it: they become an owner and the giver steps off. */
export async function acceptHandover(id: string): Promise<HandoverResult> {
	const { userId: me } = requireAccess();
	const row = await openOffer(id);
	if (row.toUserId !== me)
		throw refuse(404, "This hand-over is no longer open.", "NOT_OPEN");
	const target = targetOfRow(row);
	const where = targetWhere(target);

	const done = await db.$transaction(async () => {
		// Claim the offer first: of two taps, one wins.
		if (!(await endOffer(row.id, "accepted"))) return false;
		const giving = await ownGrantOn(row.fromUserId, target);
		if (!giving) {
			await db.handovers.where({ id: row.id }).update({ endReason: "void" });
			return null;
		}
		const now = Date.now();
		await endGrant(giving.id, "handed_over", me, true);
		if (row.keepView)
			await db.accessGrants.create({
				...where,
				userId: row.fromUserId,
				level: "view",
				grantedByUserId: me,
				supersedesGrantId: giving.id,
				seenAt: now,
			});
		const mine = await db.accessGrants
			.where({ revokedAt: null, userId: me, ...where })
			.select("id")
			.takeOptional();
		if (mine) await endGrant(mine.id, "level_changed", me, true);
		await db.accessGrants.create({
			...where,
			userId: me,
			level: "owner",
			grantedByUserId: row.fromUserId,
			supersedesGrantId: mine?.id ?? null,
			seenAt: now,
		});
		return true;
	});
	if (done === false)
		throw refuse(404, "This hand-over is no longer open.", "NOT_OPEN");
	if (done === null)
		throw refuse(
			409,
			"They are no longer an owner of this, so it can't be handed over.",
			"GIVER_GONE",
		);
	return { ...row, accountId: row.accountId, personId: row.personId };
}

/** The person it was offered to says no. */
export async function declineHandover(id: string): Promise<HandoverResult> {
	const { userId: me } = requireAccess();
	const row = await openOffer(id);
	if (row.toUserId !== me || !(await endOffer(row.id, "declined")))
		throw refuse(404, "This hand-over is no longer open.", "NOT_OPEN");
	return row;
}

/** The giver takes the offer back before it is answered. */
export async function cancelHandover(id: string): Promise<HandoverResult> {
	const { userId: me } = requireAccess();
	const row = await openOffer(id);
	if (row.fromUserId !== me || !(await endOffer(row.id, "cancelled")))
		throw refuse(404, "This hand-over is no longer open.", "NOT_OPEN");
	return row;
}
