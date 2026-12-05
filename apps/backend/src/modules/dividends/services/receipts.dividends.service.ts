import { db } from "@backend/db/db";
import { todayInIndia } from "@backend/modules/metrics/services/dates.metrics";
import {
	inList,
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import { ORPCError } from "@orpc/server";

// What reached the bank: the person's own record beside each dividend —
// when, how much, the bank's reference, or that it never came. A record
// only: returns count the announcement (ADR-026), so nothing here changes a
// figure. Recording needs edit on the account.

const bad = (message: string) =>
	new ORPCError("BAD_REQUEST", { status: 400, message });
const money2 = (n: number): string => (Math.round(n * 100) / 100).toFixed(2);

/** Record that someone answered, for the activity feed. Nothing about the dividend itself lives here. */
async function note(
	accountId: string,
	userId: string,
	payload: Record<string, unknown>,
): Promise<void> {
	await db.events.create({
		accountId,
		kind: "dividend_receipt_confirmed",
		payload: { question: "dividends", ...payload },
		actor: "user",
		userId,
		occurredAt: Date.now(),
	});
}

async function findDividend(dividendId: string) {
	const dividend = await db.dividends
		.where({ id: dividendId, isLive: true })
		.select("id", "accountId", "exDate", "amount", "state", "source")
		.takeOptional();
	// One the caller cannot see reads the same as one that is not there.
	if (!dividend)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "Dividend not found",
		});
	requireAccountLevel(dividend.accountId, "edit");
	return dividend;
}

/** "Arrived as announced" — the ones named, or every open one. Records the counted amount; the date stays to be filled in. */
export async function markReceived(input: {
	accountId: string;
	dividendIds?: string[];
}): Promise<{ marked: number }> {
	const { userId } = requireAccess();
	requireAccountLevel(input.accountId, "edit");
	const open = await db.dividends
		.where({
			accountId: input.accountId,
			isLive: true,
			state: "open",
			source: "feed",
			...(input.dividendIds ? { id: { in: inList(input.dividendIds) } } : {}),
		})
		.select("id", "amount");
	await db.$transaction(async () => {
		for (const d of open)
			await db.dividends.where({ id: d.id }).update({
				state: "received",
				receivedAmount: d.amount,
				decidedByUserId: userId,
			});
	});
	const marked = open.length;
	if (marked > 0)
		await note(input.accountId, userId, { answer: "received", count: marked });
	return { marked };
}

/** What reached the bank, when, and the bank's reference. A record only: returns count the announcement. */
export async function recordReceipt(input: {
	dividendId: string;
	receivedAmount: string;
	receivedOn: string;
	bankReference?: string;
}): Promise<void> {
	const { userId } = requireAccess();
	const dividend = await findDividend(input.dividendId);
	if (input.receivedOn > todayInIndia())
		throw bad("That date hasn’t come yet.");
	if (input.receivedOn < dividend.exDate)
		throw bad("A dividend can’t arrive before the share goes ex-dividend.");
	await db.dividends.where({ id: dividend.id }).update({
		state: "received",
		receivedAmount: money2(Number(input.receivedAmount)),
		receivedOn: input.receivedOn,
		bankReference: input.bankReference?.trim() || null,
		decidedByUserId: userId,
	});
	await note(dividend.accountId, userId, {
		answer: "received",
		dividendId: dividend.id,
		amount: input.receivedAmount,
	});
}

/** "It hasn't come": flagged to follow up. Still counted — the company owes it. */
export async function markMissing(dividendId: string): Promise<void> {
	const { userId } = requireAccess();
	const dividend = await findDividend(dividendId);
	await db.dividends.where({ id: dividend.id }).update({
		state: "missing",
		receivedAmount: null,
		receivedOn: null,
		bankReference: null,
		decidedByUserId: userId,
	});
	await note(dividend.accountId, userId, {
		answer: "missing",
		dividendId: dividend.id,
	});
}

/** Clear what was recorded. */
export async function reopenDividend(dividendId: string): Promise<void> {
	const { userId } = requireAccess();
	const dividend = await findDividend(dividendId);
	await db.dividends.where({ id: dividend.id }).update({
		state: "open",
		receivedAmount: null,
		receivedOn: null,
		bankReference: null,
		decidedByUserId: null,
	});
	await note(dividend.accountId, userId, {
		answer: "reopened",
		dividendId: dividend.id,
	});
}
