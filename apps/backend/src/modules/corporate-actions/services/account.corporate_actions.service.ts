import { db } from "@backend/db/db";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
import {
	atLeast,
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import { afterFactor } from "@connected-repo/corporate-actions/holdings";
import {
	type AccountAction,
	HOLDING_ACTIONS,
	type ShareRef,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import type { Question } from "@connected-repo/zod-schemas/kosh/statements.zod";
import {
	heldGoingInto,
	loadBooks,
	sharesOf,
} from "./holdings.corporate_actions.service";
import { salesWithoutTrades } from "./untraded_sales.corporate_actions.service";

// Corporate actions as one account sees them: read-only. What applies is
// counted; what is being checked is shown as such, and not counted yet.
// Where the broker's holdings statement and Kosh's working disagree, the
// person is told — and whether Kosh's team is already looking at that share.

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);

/**
 * A rights entitlement: the right to buy shares in a rights issue, not shares
 * (an ISIN of security type 20, INE002A20018; Zerodha's "SMLMAH-RE-R"). Kosh
 * counts the shares once taken up, so a statement listing entitlements is no
 * disagreement.
 */
const isEntitlement = (isin: string | null, symbol: string): boolean =>
	isin?.slice(7, 9) === "20" || /-RE(?:-|$)/i.test(symbol);

/** The splits, bonuses, mergers and demergers that touched what this account held, newest first. */
export async function listAccountActions(
	accountId: string,
): Promise<AccountAction[]> {
	requireAccountLevel(accountId, "view");
	const books = await loadBooks([accountId]);
	const book = books.get(accountId);
	if (!book) return [];
	const shares = [...sharesOf(book)];
	if (shares.length === 0) return [];
	const actions = await db.corporateActions
		.where({
			instrumentId: { in: shares },
			state: { in: ["applies", "review"] },
			actionType: { in: [...HOLDING_ACTIONS, "share_credit"] },
		})
		.order({ exDate: "DESC" })
		.select(
			"id",
			"instrumentId",
			"actionType",
			"exDate",
			"rawText",
			"source",
			"state",
			"quantityFactor",
			"counterpartInstrumentId",
			"confirmations",
		);
	const refs = new Map<string, ShareRef>(
		(
			await db.instruments
				.where({
					id: {
						in: [
							...new Set(
								actions.flatMap((a) => [
									a.instrumentId,
									a.counterpartInstrumentId ?? a.instrumentId,
								]),
							),
						],
					},
				})
				.select("id", "symbolCanonical", "name", "isin")
		).map((i) => [
			i.id,
			{ id: i.id, symbol: i.symbolCanonical, name: i.name, isin: i.isin },
		]),
	);
	return actions.flatMap((a) => {
		const before = heldGoingInto(book, a.exDate).get(a.instrumentId) ?? 0;
		const share = refs.get(a.instrumentId);
		if (before <= 1e-9 || !share) return [];
		const factor = a.quantityFactor === null ? null : Number(a.quantityFactor);
		return [
			{
				actionId: a.id,
				share,
				actionType: a.actionType,
				// Kosh's own note on what it read names the counts of the account it
				// read them in, which need not be this one.
				announcement: a.source === "evidence" ? null : a.rawText,
				exDate: a.exDate,
				state:
					a.state === "applies" ? ("applies" as const) : ("review" as const),
				quantityBefore: trim(before),
				quantityAfter:
					factor === null ? null : trim(afterFactor(before, factor)),
				counterpart: a.counterpartInstrumentId
					? (refs.get(a.counterpartInstrumentId) ?? null)
					: null,
				sources: [...new Set(a.confirmations.map((c) => c.source))],
			},
		];
	});
}

type MismatchQuestion = Extract<Question, { kind: "holding_mismatch" }>;

/** Where the newest holdings statement and Kosh's own working disagree. */
export async function listHoldingMismatches(
	accounts: { id: string; label: string }[],
): Promise<MismatchQuestion[]> {
	const ctx = requireAccess();
	const questions: MismatchQuestion[] = [];
	const books = await loadBooks(accounts.map((a) => a.id));
	for (const account of accounts) {
		const latest = await db.rawHoldingsSnapshots
			.where({ accountId: account.id, isLive: true })
			.order({ asOf: "DESC" })
			.select("asOf")
			.takeOptional();
		if (!latest) continue;
		const reported = await db.rawHoldingsSnapshots
			.where({ accountId: account.id, isLive: true, asOf: latest.asOf })
			.select("isin", "brokerSymbol", "quantity");
		const book = books.get(account.id);
		// Everything up to and including the statement's date counts.
		const held = heldGoingInto(book, addDays(latest.asOf, 1));
		const ids = [...new Set([...held.keys(), ...(book ? sharesOf(book) : [])])];
		const instruments =
			ids.length > 0
				? await db.instruments
						.where({ id: { in: ids } })
						.select("id", "isin", "symbolCanonical")
				: [];
		// A statement may name a share by an ISIN it has since left behind.
		const byIsin = await findInstrumentsByIsin(
			reported.flatMap((row) => (row.isin ? [row.isin] : [])),
		);
		// Shares Kosh's team is checking an action on — either side of a
		// merger — the person is told, not asked.
		const named = [...new Set([...ids, ...byIsin.values()])];
		const checking = new Set(
			named.length > 0
				? (
						await db.corporateActions
							.where({ state: "review", exDate: { lte: latest.asOf } })
							.where({
								OR: [
									{ instrumentId: { in: named } },
									{ counterpartInstrumentId: { in: named } },
								],
							})
							.where({ actionType: { not: "dividend" } })
							.select("instrumentId", "counterpartInstrumentId")
					).flatMap((a) =>
						a.counterpartInstrumentId
							? [a.instrumentId, a.counterpartInstrumentId]
							: [a.instrumentId],
					)
				: [],
		);
		const dismissed = new Set(
			(
				await db.events
					.where({
						accountId: account.id,
						kind: "user_resolution",
						supersededByEventId: null,
						payload: {
							jsonSupersetOf: {
								question: "holding_mismatch",
								asOf: latest.asOf,
							},
						},
					})
					.select("payload")
			).map((e) => (e.payload as { symbol?: string }).symbol),
		);

		// A buyback or an open or delisting offer NSE announced in the year
		// before the statement: the likely reason it shows fewer.
		const offers = new Map<
			string,
			{ kind: "buyback" | "offer"; date: string; price: number | null }
		>();
		if (named.length > 0)
			for (const a of await db.corporateActions
				.where({
					instrumentId: { in: named },
					actionType: { in: ["buyback", "delisting"] },
					state: { not: "rejected" },
					exDate: { gte: addDays(latest.asOf, -365), lte: latest.asOf },
				})
				.order({ exDate: "ASC" })
				.select("instrumentId", "actionType", "exDate", "amountPerShare"))
				offers.set(a.instrumentId, {
					kind: a.actionType === "buyback" ? "buyback" : "offer",
					date: a.exDate,
					price: a.amountPerShare === null ? null : Number(a.amountPerShare),
				});

		// A sale the ledger shows and no tradebook has — of the share itself,
		// or of one that later became it in a merger.
		const untraded = await salesWithoutTrades(account.id, book);
		const symbolOf = new Map(instruments.map((i) => [i.id, i.symbolCanonical]));
		const untradedSaleOf = (
			instrumentId: string,
		): MismatchQuestion["untradedSale"] => {
			const sources = [
				instrumentId,
				...(book?.events ?? []).flatMap((e) =>
					e.counterpartId === instrumentId && !e.keep ? [e.instrumentId] : [],
				),
			];
			let newest: MismatchQuestion["untradedSale"] = null;
			for (const id of sources) {
				const date = untraded.get(id);
				const symbol = symbolOf.get(id);
				if (date && symbol && (!newest || newest.date < date))
					newest = { symbol, date };
			}
			return newest;
		};

		const seen = new Set<string>();
		const push = (
			symbol: string,
			instrumentId: string | null,
			expected: number,
			said: number,
		) => {
			if (Math.abs(expected - said) < 1e-6 || dismissed.has(symbol)) return;
			const ratio = expected > 1e-9 && said > 1e-9 ? said / expected : null;
			// A clean multiple (×2, ×5, ×1.5) or its inverse smells of a split or bonus.
			const clean =
				ratio !== null &&
				Math.abs(ratio * 2 - Math.round(ratio * 2)) < 1e-6 &&
				ratio !== 1;
			questions.push({
				kind: "holding_mismatch",
				id: `mismatch:${account.id}:${symbol}:${latest.asOf}`,
				account,
				canAnswer: atLeast(ctx.accountLevels.get(account.id), "edit"),
				instrumentId,
				symbol,
				asOf: latest.asOf,
				expected: trim(expected),
				reported: trim(said),
				likelyFactor: clean ? ratio : null,
				beingChecked: instrumentId !== null && checking.has(instrumentId),
				offer:
					instrumentId !== null && said < expected
						? (offers.get(instrumentId) ?? null)
						: null,
				untradedSale:
					instrumentId !== null && said < expected
						? untradedSaleOf(instrumentId)
						: null,
			});
		};
		for (const row of reported) {
			if (isEntitlement(row.isin, row.brokerSymbol)) continue;
			const instrumentId = row.isin ? byIsin.get(row.isin) : undefined;
			const instrument = instruments.find((i) => i.id === instrumentId);
			if (instrument) seen.add(instrument.id);
			push(
				instrument?.symbolCanonical ?? row.brokerSymbol,
				instrumentId ?? null,
				instrumentId ? (held.get(instrumentId) ?? 0) : 0,
				Number(row.quantity),
			);
		}
		// Held by Kosh's working, absent from the statement.
		for (const instrument of instruments) {
			if (seen.has(instrument.id)) continue;
			push(
				instrument.symbolCanonical,
				instrument.id,
				held.get(instrument.id) ?? 0,
				0,
			);
		}
	}
	return questions;
}

/** "Yes, I know" for a holdings mismatch: do not ask about this share for this statement again. */
export async function dismissMismatch(input: {
	accountId: string;
	symbol: string;
	asOf: string;
}): Promise<void> {
	const { userId } = requireAccess();
	requireAccountLevel(input.accountId, "edit");
	await db.events.create({
		accountId: input.accountId,
		kind: "user_resolution",
		payload: {
			question: "holding_mismatch",
			symbol: input.symbol,
			asOf: input.asOf,
		},
		actor: "user",
		userId,
		occurredAt: Date.now(),
	});
}
