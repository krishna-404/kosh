import { db } from "@backend/db/db";
import type {
	Confirmation,
	NewAction,
	ReviewDecision,
	ReviewItem,
	ShareRef,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { ORPCError } from "@orpc/server";
import {
	heldGoingInto,
	holdingsChanged,
	loadBooks,
} from "./holdings.corporate_actions.service";

// The superadmin's desk. Nobody else decides what a corporate action did:
// it is the same for every account that held the share. A decision here is
// final for Kosh's own checks (they never move a reviewed row again), and
// every decision names what the reviewer read.

const notFound = () =>
	new ORPCError("NOT_FOUND", { status: 404, message: "Not found" });
const bad = (message: string) =>
	new ORPCError("BAD_REQUEST", { status: 400, message });

async function shareRefs(
	ids: readonly (string | null)[],
): Promise<Map<string, ShareRef>> {
	const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
	if (wanted.length === 0) return new Map();
	const rows = await db.instruments
		.where({ id: { in: wanted } })
		.select("id", "symbolCanonical", "name", "isin");
	return new Map(
		rows.map((r) => [
			r.id,
			{ id: r.id, symbol: r.symbolCanonical, name: r.name, isin: r.isin },
		]),
	);
}

/** A share whose symbol or name contains the text, or whose ISIN it is. */
const shareMatching = (text: string) => [
	{ symbolCanonical: { contains: text } },
	{ name: { contains: text } },
	{ isin: text.toUpperCase() },
];

/** How many accounts held the share going into each action's ex-date. */
async function holdersOf(
	actions: { instrumentId: string; exDate: string; id: string }[],
): Promise<Map<string, number>> {
	const counts = new Map<string, number>();
	if (actions.length === 0) return counts;
	const accounts = await db.trades
		.unscope("default")
		.where({
			isLive: true,
			instrumentId: { in: [...new Set(actions.map((a) => a.instrumentId))] },
		})
		.distinct()
		.pluck("accountId");
	const books = await loadBooks(accounts);
	for (const a of actions) {
		let n = 0;
		for (const book of books.values())
			if ((heldGoingInto(book, a.exDate).get(a.instrumentId) ?? 0) > 1e-9) n++;
		counts.set(a.id, n);
	}
	return counts;
}

export async function listForReview(input: {
	state: "review" | "applies" | "rejected" | "info" | "all";
	search?: string;
	limit: number;
}): Promise<ReviewItem[]> {
	const text = input.search?.trim();
	const matching = text
		? await db.instruments.whereOneOf(...shareMatching(text)).pluck("id")
		: null;
	if (matching && matching.length === 0) return [];
	const rows = await db.corporateActions
		.where({
			...(input.state === "all" ? {} : { state: input.state }),
			...(matching ? { instrumentId: { in: matching } } : {}),
			// Meetings and the like are not worth a reviewer's time; dividends are only listed when asked for.
			...(input.state === "review" ? { actionType: { not: "dividend" } } : {}),
		})
		.order({ exDate: "DESC" })
		.limit(input.limit)
		.select(
			"id",
			"instrumentId",
			"actionType",
			"exDate",
			"recordDate",
			"quantityFactor",
			"amountPerShare",
			"rawText",
			"source",
			"state",
			"stateReason",
			"confirmations",
			"counterpartInstrumentId",
			"costFraction",
			"reviewedByUserId",
			"reviewedAt",
			"reviewNote",
		);
	const shares = await shareRefs(
		rows.flatMap((r) => [r.instrumentId, r.counterpartInstrumentId]),
	);
	const holders = await holdersOf(rows);
	const reviewers = new Map(
		(
			await db.users
				.where({
					id: {
						in: [
							...new Set(
								rows.flatMap((r) =>
									r.reviewedByUserId ? [r.reviewedByUserId] : [],
								),
							),
						],
					},
				})
				.select("id", "name")
		).map((u) => [u.id, u.name]),
	);
	return rows.flatMap((r) => {
		const share = shares.get(r.instrumentId);
		if (!share) return [];
		return [
			{
				actionId: r.id,
				share,
				actionType: r.actionType,
				exDate: r.exDate,
				recordDate: r.recordDate,
				quantityFactor:
					r.quantityFactor === null ? null : String(Number(r.quantityFactor)),
				amountPerShare: r.amountPerShare,
				rawText: r.rawText,
				source: r.source,
				state: r.state as ReviewItem["state"],
				stateReason: r.stateReason,
				confirmations: r.confirmations,
				counterpart: r.counterpartInstrumentId
					? (shares.get(r.counterpartInstrumentId) ?? null)
					: null,
				costFraction:
					r.costFraction === null ? null : String(Number(r.costFraction)),
				accountsHolding: holders.get(r.id) ?? 0,
				reviewedBy: r.reviewedByUserId
					? (reviewers.get(r.reviewedByUserId) ?? "A superadmin")
					: null,
				reviewedAt: r.reviewedAt,
				reviewNote: r.reviewNote,
			},
		];
	});
}

async function counterpartOk(
	instrumentId: string,
	counterpartId: string | undefined,
): Promise<void> {
	if (!counterpartId) return;
	if (counterpartId === instrumentId)
		throw bad("A company cannot merge into itself.");
	if (!(await db.instruments.where({ id: counterpartId }).exists()))
		throw bad("That company is not known to Kosh.");
}

/** A superadmin's verdict. Holdings everywhere follow at once. */
export async function decide(
	decision: ReviewDecision,
	userId: string,
): Promise<void> {
	const action = await db.corporateActions
		.where({ id: decision.actionId })
		.select(
			"id",
			"instrumentId",
			"state",
			"confirmations",
			"counterpartInstrumentId",
		)
		.takeOptional();
	if (!action) throw notFound();
	const reviewed = {
		reviewedByUserId: userId,
		reviewedAt: Date.now(),
		reviewNote: decision.note,
	};

	if (decision.verdict === "applies") {
		await counterpartOk(action.instrumentId, decision.counterpartInstrumentId);
		const confirmations: Confirmation[] = [
			...action.confirmations.filter((c) => c.source !== "superadmin"),
			{
				source: "superadmin",
				factor: decision.quantityFactor,
				detail: decision.note,
			},
		];
		await db.corporateActions.where({ id: action.id }).update({
			actionType: decision.actionType,
			exDate: decision.exDate,
			quantityFactor: String(decision.quantityFactor),
			counterpartInstrumentId: decision.counterpartInstrumentId ?? null,
			costFraction:
				decision.actionType === "demerger"
					? String(decision.costFraction ?? 0)
					: decision.actionType === "merger"
						? "1"
						: null,
			state: "applies",
			stateReason: null,
			confirmations,
			...reviewed,
		});
	} else {
		await db.corporateActions.where({ id: action.id }).update({
			state: decision.verdict,
			stateReason:
				decision.verdict === "rejected"
					? "Rejected by a superadmin"
					: "Kept for the record by a superadmin",
			...reviewed,
		});
	}
	await holdingsChanged(
		[
			action.instrumentId,
			action.counterpartInstrumentId,
			decision.verdict === "applies" ? decision.counterpartInstrumentId : null,
		].filter((id): id is string => !!id),
	);
}

/** An action no feed carries — a BSE-only share's bonus, a merger's terms — entered from the company's filing. */
export async function createAction(
	input: NewAction,
	userId: string,
): Promise<{ actionId: string }> {
	if (!(await db.instruments.where({ id: input.instrumentId }).exists()))
		throw notFound();
	await counterpartOk(input.instrumentId, input.counterpartInstrumentId);
	const created = await db.corporateActions.create({
		instrumentId: input.instrumentId,
		actionType: input.actionType,
		exDate: input.exDate,
		quantityFactor: String(input.quantityFactor),
		rawText: input.note,
		confidence: "high",
		source: "superadmin",
		createdByUserId: userId,
		state: "applies",
		confirmations: [
			{
				source: "superadmin",
				factor: input.quantityFactor,
				detail: input.note,
			},
		],
		counterpartInstrumentId: input.counterpartInstrumentId ?? null,
		costFraction:
			input.actionType === "demerger"
				? String(input.costFraction ?? 0)
				: input.actionType === "merger"
					? "1"
					: null,
		reviewedByUserId: userId,
		reviewedAt: Date.now(),
		reviewNote: input.note,
	});
	await holdingsChanged([
		input.instrumentId,
		...(input.counterpartInstrumentId ? [input.counterpartInstrumentId] : []),
	]);
	return { actionId: created.id };
}

/**
 * Shares to pick from, by symbol, name or ISIN. Instruments are shared
 * reference data; a merger's company that nobody holds yet is known to Kosh
 * once the exchange's file has listed it, or once a broker named it.
 */
export async function searchShares(text: string): Promise<ShareRef[]> {
	const rows = await db.instruments
		.where({ slug: null })
		.whereOneOf(...shareMatching(text))
		.order({ symbolCanonical: "ASC" })
		.limit(20)
		.select("id", "symbolCanonical", "name", "isin");
	return rows.map((r) => ({
		id: r.id,
		symbol: r.symbolCanonical,
		name: r.name,
		isin: r.isin,
	}));
}
