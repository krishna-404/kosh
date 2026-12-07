import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { logger } from "@backend/utils/logger.utils";
import {
	triggerNotification,
	upsertSubscriber,
} from "@backend/utils/notifications.utils";
import type { AccessLevel } from "@connected-repo/zod-schemas/enums.zod";

// Telling people about sharing. Best-effort and after the fact: sharing has
// already happened by the time this runs, and a notification that cannot be
// sent must never undo it. Does nothing when Novu is not configured.

const LEVEL_WORDS: Record<AccessLevel, string> = {
	view: "can see holdings, cash flows and returns, and how each number was worked out",
	edit: "can see everything, upload statements, undo an upload and answer questions",
	owner:
		"can see and change everything, including who else has access — once an owner confirms it is you",
};

async function send(input: {
	grantId: string;
	inviteToken: string | null;
	by: { name: string };
}): Promise<void> {
	const grant = await db.accessGrants
		.where({ id: input.grantId })
		.select(
			"personId",
			"accountId",
			"userId",
			"invitedEmail",
			"level",
			"expiresAt",
		)
		.takeOptional();
	if (!grant) return;

	const label = grant.accountId
		? await db.brokerAccounts
				.unscope("default")
				.find(grant.accountId)
				.get("label")
		: await db.persons
				.unscope("default")
				.find(grant.personId as string)
				.get("displayName");
	// Someone who already uses Kosh is told the way they chose (notify).
	if (grant.userId) {
		const what = grant.accountId ? label : `all of ${label}'s accounts`;
		await notify([grant.userId], "access_shared", {
			title: `${firstName(input.by.name)} shared ${what} with you`,
			body: `You ${LEVEL_WORDS[grant.level]}.`,
			path: "/shared",
		});
		return;
	}
	const email = grant.invitedEmail;
	if (!email) return;

	// Someone who is not a login yet is reached as a subscriber of their own,
	// keyed by the address, so nothing links them to an account before sign-in.
	const subscriberId = `invite:${email}`;
	await upsertSubscriber(subscriberId, { email });

	const path = input.inviteToken ? `/invite/${input.inviteToken}` : "/shared";
	await triggerNotification({
		workflowId: "access-shared",
		subscriberId,
		payload: {
			inviterName: input.by.name,
			email,
			scope: grant.accountId ? "account" : "holder",
			targetLabel: label,
			levelWords: LEVEL_WORDS[grant.level],
			path,
			url: `${env.WEBAPP_URL}${path}`,
			wrongPersonUrl: input.inviteToken
				? `${env.WEBAPP_URL}/invite/${input.inviteToken}/wrong-person`
				: `${env.WEBAPP_URL}/shared`,
			expiresOn: grant.expiresAt
				? new Date(grant.expiresAt).toLocaleDateString("en-IN", {
						day: "numeric",
						month: "short",
						year: "numeric",
					})
				: "you are removed",
		},
	});
}

/** Fire-and-forget: never throws, never delays the response. */
export function notifyShared(input: {
	grantId: string;
	inviteToken: string | null;
	by: { name: string };
}): void {
	void send(input).catch((error) =>
		logger.warn(
			{ error, grantId: input.grantId },
			"Could not send the share notification",
		),
	);
}

/**
 * Who, besides `exceptUserId`, can answer questions on an account: everyone
 * whose access to it — directly or through its holder — is Can edit or Owner.
 * (An Owner invite not yet confirmed counts as Can view, so it is left out.)
 */
export const answerersOf = (
	accountId: string,
	exceptUserId: string,
): Promise<string[]> => atLevels(accountId, ["edit", "owner"], exceptUserId);

/** The account's owners (confirmed), directly or through its holder. */
export const ownersOf = (accountId: string): Promise<string[]> =>
	atLevels(accountId, ["owner"], null);

async function atLevels(
	accountId: string,
	levels: AccessLevel[],
	exceptUserId: string | null,
): Promise<string[]> {
	const account = await db.brokerAccounts
		.unscope("default")
		.where({ id: accountId })
		.select("personId")
		.takeOptional();
	if (!account) return [];
	const grants = await db.accessGrants
		.where({
			revokedAt: null,
			userId: { not: null },
			needsConfirmation: false,
			level: { in: levels },
			OR: [{ accountId }, { personId: account.personId, accountId: null }],
		})
		.select("userId");
	return [...new Set(grants.map((g) => g.userId as string))].filter(
		(id) => id !== exceptUserId,
	);
}

/** A first name keeps a push title on one line: "Anil Mehta" → "Anil". */
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

const accountLabelOf = async (accountId: string): Promise<string | null> =>
	(
		await db.brokerAccounts
			.unscope("default")
			.where({ id: accountId })
			.select("label")
			.takeOptional()
	)?.label ?? null;

/** "Asha · Zerodha", or "all of Asha's accounts"; null when it is gone. */
async function targetWords(
	accountId: string | null,
	personId: string | null,
): Promise<string | null> {
	if (accountId) return accountLabelOf(accountId);
	const name = (
		await db.persons
			.unscope("default")
			.where({ id: personId as string })
			.select("displayName")
			.takeOptional()
	)?.displayName;
	return name ? `all of ${name}'s accounts` : null;
}

/** Everyone besides `exceptUserId` who can see an account, directly or through its holder. */
async function viewersOf(
	accountId: string,
	exceptUserId: string,
): Promise<string[]> {
	const account = await db.brokerAccounts
		.unscope("default")
		.where({ id: accountId })
		.select("personId")
		.takeOptional();
	if (!account) return [];
	const grants = await db.accessGrants
		.where({
			revokedAt: null,
			userId: { not: null },
			OR: [{ accountId }, { personId: account.personId, accountId: null }],
		})
		.select("userId", "expiresAt");
	const now = Date.now();
	return [
		...new Set(
			grants
				.filter((g) => g.expiresAt === null || g.expiresAt > now)
				.map((g) => g.userId as string),
		),
	].filter((id) => id !== exceptUserId);
}

async function sendQuestions(input: {
	accountId: string;
	count: number;
	by: { id: string; name: string };
}): Promise<void> {
	const label = await accountLabelOf(input.accountId);
	if (!label) return;
	const count =
		input.count === 1 ? "1 question needs" : `${input.count} questions need`;
	await notify(
		await answerersOf(input.accountId, input.by.id),
		"questions_waiting",
		{
			title: `${label}: ${count} an answer`,
			body: `${firstName(input.by.name)} added a statement. Returns use Kosh’s best guess until someone answers.`,
			path: `/accounts/${input.accountId}?tab=statements`,
		},
	);
}

/**
 * After an upload that left questions: tell the other people who can answer
 * them. Fire-and-forget: never throws, never delays the response.
 */
export function notifyQuestions(input: {
	accountId: string;
	count: number;
	by: { id: string; name: string };
}): void {
	if (input.count <= 0) return;
	void sendQuestions(input).catch((error) =>
		logger.warn(
			{ error, accountId: input.accountId },
			"Could not send the questions notification",
		),
	);
}

/**
 * After a statement went in: tell the others who can see the account. Those
 * who can answer its questions hear about the questions instead, once.
 * Fire-and-forget.
 */
export function notifyStatementAdded(input: {
	accountId: string;
	fileName: string;
	questions: number;
	by: { id: string; name: string };
}): void {
	const run = async () => {
		const label = await accountLabelOf(input.accountId);
		if (!label) return;
		const answerers =
			input.questions > 0
				? new Set(await answerersOf(input.accountId, input.by.id))
				: new Set();
		const others = (await viewersOf(input.accountId, input.by.id)).filter(
			(id) => !answerers.has(id),
		);
		await notify(others, "statement_added", {
			title: `${firstName(input.by.name)} added a statement to ${label}`,
			body: input.fileName,
			path: `/accounts/${input.accountId}?tab=statements`,
		});
	};
	void run().catch((error) =>
		logger.warn(
			{ error, accountId: input.accountId },
			"Could not send the statement notification",
		),
	);
}

/** After an upload was taken back out: tell the others who can see the account. Fire-and-forget. */
export function notifyUploadUndone(input: {
	accountId: string;
	fileName: string | null;
	by: { id: string; name: string };
}): void {
	const run = async () => {
		const label = await accountLabelOf(input.accountId);
		if (!label) return;
		await notify(
			await viewersOf(input.accountId, input.by.id),
			"upload_undone",
			{
				title: `${firstName(input.by.name)} undid an upload on ${label}`,
				body: input.fileName
					? `${input.fileName}. Its trades and cash flows are out of the figures.`
					: "Its trades and cash flows are out of the figures.",
				path: `/accounts/${input.accountId}?tab=statements`,
			},
		);
	};
	void run().catch((error) =>
		logger.warn(
			{ error, accountId: input.accountId },
			"Could not send the undo notification",
		),
	);
}

/**
 * Someone's access changed: a new level, or removed. Told to them alone,
 * whatever they chose, in the app at least. Fire-and-forget.
 */
export function notifyAccessChanged(input: {
	userId: string;
	accountId: string | null;
	personId: string | null;
	change: { level: AccessLevel } | "removed";
	by: { name: string };
}): void {
	const run = async () => {
		const what = await targetWords(input.accountId, input.personId);
		if (!what) return;
		const who = firstName(input.by.name);
		await notify(
			[input.userId],
			"access_changed",
			input.change === "removed"
				? {
						title: `${who} removed your access to ${what}`,
						body: "It no longer shows in Kosh for you.",
						path: "/shared",
					}
				: {
						title: `${who} changed your access to ${what}`,
						body: `You now ${LEVEL_WORDS[input.change.level]}.`,
						path: "/shared",
					},
		);
	};
	void run().catch((error) =>
		logger.warn(
			{ error, userId: input.userId },
			"Could not send the access notification",
		),
	);
}

/**
 * A hand-over, told to the other side: the offer to the person it is for;
 * their answer to the giver. A cancelled offer is not news (it just goes).
 */
export function notifyHandover(input: {
	step: "offered" | "accepted" | "declined";
	fromUserId: string;
	toUserId: string;
	accountId: string | null;
	personId: string | null;
	keepView: boolean;
	by: { name: string };
}): void {
	const run = async () => {
		const what = await targetWords(input.accountId, input.personId);
		if (!what) return;
		const who = firstName(input.by.name);
		if (input.step === "offered")
			await notify([input.toUserId], "access_changed", {
				title: `${who} wants to hand over ${what} to you`,
				body: input.keepView
					? "You'd become an owner, and they'd keep view. Accept or decline in Kosh."
					: "You'd become an owner, and they'd step off. Accept or decline in Kosh.",
				path: "/shared",
			});
		else if (input.step === "accepted")
			await notify([input.fromUserId], "access_changed", {
				title: `${who} took over ${what}`,
				body: input.keepView
					? "They're an owner now. You can still see it."
					: "They're an owner now. It no longer shows in Kosh for you.",
				path: "/accounts",
			});
		else
			await notify([input.fromUserId], "access_changed", {
				title: `${who} declined to take over ${what}`,
				body: "You're still its owner.",
				path: "/accounts",
			});
	};
	void run().catch((error) =>
		logger.warn({ error }, "Could not send the hand-over notification"),
	);
}
