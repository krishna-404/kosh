import { db } from "@backend/db/db";
import {
	heldGoingInto,
	loadBooks,
	onHoldingsChanged,
	sharesOf,
} from "@backend/modules/corporate-actions/services/holdings.corporate_actions.service";
import { todayInIndia } from "@backend/modules/metrics/services/dates.metrics";
import {
	bumpLedger,
	setDividendSource,
} from "@backend/modules/metrics/services/series.metrics.service";
import {
	atLeast,
	inList,
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import type {
	Dividend,
	DividendList,
} from "@connected-repo/zod-schemas/kosh/income.zod";
import { ORPCError } from "@orpc/server";

// Dividends.
//
// In India a dividend is paid to the holder's bank, not into the broker's
// ledger — so no statement Kosh reads ever shows it, and a return worked
// out from the ledger alone is too low for anyone who holds dividend-paying
// shares. Kosh works out what was due (the announcement × the shares held
// going into the ex-date) and counts it on the ex-date as money the account
// earned and paid out. That figure is final for returns. What reached the
// bank — when, how much, the bank's reference — is the person's own record,
// kept beside it so a difference (tax deducted, a payment that never came)
// can be followed up.

const bad = (message: string) =>
	new ORPCError("BAD_REQUEST", { status: 400, message });
const money2 = (n: number): string => (Math.round(n * 100) / 100).toFixed(2);
const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);

/**
 * Bring the dividends due in line with what is held: add what is newly due,
 * correct what changed (more trades came in, a split started to apply), and
 * retire what no longer applies. The amount always follows the announcement;
 * what a person recorded of the bank is kept as it was, and comes back with
 * the row if it applies again.
 * Returns the number of rows added, corrected or retired.
 */
export async function settleDividends(accountId?: string): Promise<number> {
	const today = todayInIndia();
	const accountIds = accountId
		? [accountId]
		: (
				await db.$query<{
					account_id: string;
				}>`SELECT DISTINCT account_id FROM trades WHERE is_live`
			).rows.map((r) => r.account_id);
	// What each account held, through splits, bonuses, mergers and demergers.
	const books = await loadBooks(accountIds);

	const standing = await db.dividends
		.unscope("default")
		.where({ source: "feed", ...(accountId ? { accountId } : {}) })
		.order({ isLive: "DESC" })
		.select(
			"id",
			"accountId",
			"corporateActionId",
			"quantity",
			"amount",
			"isLive",
		);
	// One row per action and account; a live one wins over a retired one.
	const byKey = new Map<string, (typeof standing)[number]>();
	for (const d of standing) {
		const key = `${d.corporateActionId}:${d.accountId}`;
		if (!byKey.has(key)) byKey.set(key, d);
	}
	const seen = new Set<string>();
	const touched = new Set<string>();
	let changes = 0;

	const everyShare = [
		...new Set([...books.values()].flatMap((b) => [...sharesOf(b)])),
	];
	const actions =
		everyShare.length === 0
			? []
			: await db.corporateActions.where({
					actionType: "dividend",
					state: "applies",
					instrumentId: { in: everyShare },
					exDate: { lte: today },
				}).whereSql`"amount_per_share" IS NOT NULL AND "amount_per_share" > 0`
					.order({ exDate: "ASC" })
					.select("id", "instrumentId", "exDate", "amountPerShare");

	for (const [account, book] of books) {
		const shares = sharesOf(book);
		for (const action of actions) {
			if (!shares.has(action.instrumentId)) continue;
			const quantity =
				heldGoingInto(book, action.exDate).get(action.instrumentId) ?? 0;
			if (quantity <= 1e-9) continue;
			const key = `${action.id}:${account}`;
			seen.add(key);
			const amount = money2(quantity * Number(action.amountPerShare));
			const have = byKey.get(key);
			if (!have) {
				await db.dividends.create({
					accountId: account,
					instrumentId: action.instrumentId,
					corporateActionId: action.id,
					exDate: action.exDate,
					receivedOn: null,
					quantity: trim(quantity),
					amountPerShare: action.amountPerShare as string,
					amount,
					state: "open",
					source: "feed",
				});
			} else if (
				!have.isLive ||
				Number(have.amount) !== Number(amount) ||
				Number(have.quantity) !== quantity
			) {
				await db.dividends
					.unscope("default")
					.where({ id: have.id })
					.update({ quantity: trim(quantity), amount, isLive: true });
			} else continue;
			touched.add(account);
			changes++;
		}
	}

	// The shares it rested on are no longer there, or the announcement no longer applies.
	for (const d of standing) {
		if (!d.isLive || seen.has(`${d.corporateActionId}:${d.accountId}`))
			continue;
		await db.dividends
			.unscope("default")
			.where({ id: d.id })
			.update({ isLive: false });
		touched.add(d.accountId);
		changes++;
	}

	for (const id of touched) await bumpLedger(id);
	return changes;
}

// A split, bonus or merger starting or stopping to apply changes the shares a dividend was due on.
onHoldingsChanged(() => settleDividends());

// What returns count: every dividend an announcement carries, on its ex-date, at the announced amount.
setDividendSource(async (accountId) =>
	(
		await db.dividends
			.where({ accountId, isLive: true, source: "feed" })
			.order({ exDate: "ASC" })
			.select("id", "instrumentId", "exDate", "amount", "state")
	).map((d) => ({
		id: d.id,
		instrumentId: d.instrumentId,
		date: d.exDate,
		amount: Number(d.amount),
		confirmed: d.state === "received",
	})),
);

export async function listDividends(accountId: string): Promise<DividendList> {
	const ctx = requireAccess();
	requireAccountLevel(accountId, "view");
	const account = await db.brokerAccounts
		.where({ id: accountId })
		.select("id", "label")
		.take();
	const rows = await db.dividends
		.where({ accountId, isLive: true })
		.order({ exDate: "DESC", createdAt: "DESC" })
		.select(
			"id",
			"instrumentId",
			"corporateActionId",
			"exDate",
			"receivedOn",
			"receivedAmount",
			"bankReference",
			"quantity",
			"amountPerShare",
			"amount",
			"state",
			"source",
		);
	const instruments = new Map(
		(rows.length > 0
			? await db.instruments
					.where({ id: { in: [...new Set(rows.map((r) => r.instrumentId))] } })
					.select("id", "symbolCanonical", "name")
			: []
		).map((i) => [i.id, i]),
	);
	const actionIds = rows.flatMap((r) =>
		r.corporateActionId ? [r.corporateActionId] : [],
	);
	const words = new Map(
		(actionIds.length > 0
			? await db.corporateActions
					.where({ id: { in: actionIds } })
					.select("id", "rawText")
			: []
		).map((a) => [a.id, a.rawText]),
	);

	const dividends: Dividend[] = rows.map((r) => {
		const counted = r.source === "feed";
		const difference =
			r.receivedAmount === null
				? null
				: money2(Number(r.receivedAmount) - (counted ? Number(r.amount) : 0));
		return {
			id: r.id,
			instrumentId: r.instrumentId,
			symbol: instruments.get(r.instrumentId)?.symbolCanonical ?? "",
			name: instruments.get(r.instrumentId)?.name ?? "",
			exDate: r.exDate,
			quantity: trim(Number(r.quantity)),
			amountPerShare: trim(Number(r.amountPerShare)),
			amount: r.amount,
			counted,
			state: (["open", "received", "missing"].includes(r.state)
				? r.state
				: "open") as Dividend["state"],
			receivedOn: r.receivedOn,
			receivedAmount: r.receivedAmount,
			bankReference: r.bankReference,
			difference: counted ? difference : null,
			source: counted ? "feed" : "person",
			announcement: r.corporateActionId
				? (words.get(r.corporateActionId) ?? null)
				: null,
		};
	});
	const tally = (list: Dividend[], amount: (d: Dividend) => number) => ({
		count: list.length,
		total: money2(list.reduce((sum, d) => sum + amount(d), 0)),
	});
	const counted = dividends.filter((d) => d.counted);
	const followUp = counted.filter(
		(d) =>
			d.state === "missing" ||
			(d.difference !== null && Number(d.difference) !== 0),
	);
	return {
		account,
		canAnswer: atLeast(ctx.accountLevels.get(accountId), "edit"),
		counted: tally(counted, (d) => Number(d.amount)),
		received: tally(
			counted.filter((d) => d.state === "received"),
			(d) => Number(d.receivedAmount ?? 0),
		),
		open: tally(
			counted.filter((d) => d.state === "open"),
			(d) => Number(d.amount),
		),
		followUp: tally(followUp, (d) =>
			d.state === "missing" ? -Number(d.amount) : Number(d.difference ?? 0),
		),
		dividends,
	};
}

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
