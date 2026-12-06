import { db } from "@backend/db/db";
import { bumpLedger } from "@backend/modules/metrics/services/series.metrics.service";
import { setHoldingEventSource } from "@backend/modules/metrics/services/series_sources.metrics";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import {
	eventsReaching,
	type HoldingEvent,
	holdingsAtStartOf,
	type SignedTrade,
} from "@connected-repo/corporate-actions/holdings";
import { HOLDING_ACTIONS } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";

// What an account held of each share on a day: its trades, plus the
// corporate actions that apply — decided once, centrally, the same for every
// account. Splits, bonuses and consolidations change a count; a merger moves
// the holding to another company; a demerger adds one.

/** The actions that apply, as holding events, for these shares and every company they lead to. */
async function loadHoldingEvents(
	instrumentIds: Iterable<string>,
	options: { except?: string } = {},
): Promise<HoldingEvent[]> {
	const start = [...new Set(instrumentIds)];
	const reached = new Set(start);
	const found = new Map<string, HoldingEvent>();
	let frontier = start;
	while (frontier.length > 0) {
		const rows = await db.corporateActions
			.where({
				state: "applies",
				actionType: { in: [...HOLDING_ACTIONS] },
				instrumentId: { in: frontier },
				...(options.except ? { id: { not: options.except } } : {}),
				quantityFactor: { not: null },
			})
			.whereOneOf(
				{ quantityFactor: { gt: 0 } },
				{ actionType: "extinguishment" },
			)
			.select(
				"id",
				"instrumentId",
				"actionType",
				"exDate",
				"quantityFactor",
				"counterpartInstrumentId",
				"costFraction",
			);
		frontier = [];
		for (const r of rows) {
			const merging = r.actionType === "merger" || r.actionType === "demerger";
			const counterpartId = merging ? r.counterpartInstrumentId : null;
			// A merger without the company it becomes cannot be followed; it waits for review.
			if (merging && !counterpartId) continue;
			found.set(r.id, {
				instrumentId: r.instrumentId,
				date: r.exDate,
				factor: Number(r.quantityFactor),
				counterpartId,
				keep: r.actionType === "demerger",
				costFraction:
					r.actionType === "demerger" ? Number(r.costFraction ?? 0) : 1,
			});
			if (counterpartId && !reached.has(counterpartId)) {
				reached.add(counterpartId);
				frontier.push(counterpartId);
			}
		}
	}
	return eventsReaching(start, [...found.values()]);
}

export interface Book {
	trades: SignedTrade[];
	events: HoldingEvent[];
}

/** Each account's trades and the events that touch what it traded. */
export async function loadBooks(
	accountIds: readonly string[],
	options: { except?: string } = {},
): Promise<Map<string, Book>> {
	const books = new Map<string, Book>();
	if (accountIds.length === 0) return books;
	const rows = await db.trades
		.where({ isLive: true, accountId: { in: [...accountIds] } })
		.order({ tradeDate: "ASC" })
		.select("accountId", "instrumentId", "tradeDate", "side", "quantity");
	const events = await loadHoldingEvents(
		rows.map((t) => t.instrumentId),
		options,
	);
	for (const id of accountIds) books.set(id, { trades: [], events: [] });
	for (const t of rows)
		books.get(t.accountId)?.trades.push({
			instrumentId: t.instrumentId,
			date: t.tradeDate,
			quantity: t.side === "buy" ? Number(t.quantity) : -Number(t.quantity),
		});
	for (const [, book] of books) {
		const traded = new Set(book.trades.map((t) => t.instrumentId));
		book.events = eventsReaching(traded, events);
	}
	return books;
}

/**
 * What was held going into `date`: trades before it and events before it.
 * An event ON the day is left out — a dividend with the same ex-date as a
 * bonus is paid on the shares held before the bonus.
 */
export function heldGoingInto(
	book: Book | undefined,
	date: string,
): Map<string, number> {
	if (!book) return new Map();
	return holdingsAtStartOf(
		book.trades,
		book.events.filter((e) => e.date < date),
		date,
	);
}

/** Every share an account has held: traded, or reached through a merger or demerger. */
export const sharesOf = (book: Book): Set<string> =>
	new Set([
		...book.trades.map((t) => t.instrumentId),
		...book.events.flatMap((e) => (e.counterpartId ? [e.counterpartId] : [])),
	]);

// ─── When what is held changes ──────────────────────────────────────────

/**
 * What else rests on the holdings and must be worked out again — dividends
 * are due on the shares held, so they follow. Registered by those modules;
 * this one does not know them.
 */
const listeners: ((accountId?: string) => Promise<unknown>)[] = [];
export const onHoldingsChanged = (
	listener: (accountId?: string) => Promise<unknown>,
): void => {
	listeners.push(listener);
};

/** These shares, and every share an applied merger or demerger turned into one of them, transitively. */
async function sharesLeadingTo(
	instrumentIds: readonly string[],
): Promise<Set<string>> {
	const reached = new Set(instrumentIds);
	let frontier = [...reached];
	while (frontier.length > 0) {
		const next = await db.corporateActions
			.where({ state: "applies", counterpartInstrumentId: { in: frontier } })
			.pluck("instrumentId");
		frontier = next.filter((id) => !reached.has(id));
		for (const id of frontier) reached.add(id);
	}
	return reached;
}

/** An action on these shares started or stopped applying: everyone who held them is worked out again. */
export async function holdingsChanged(
	instrumentIds: readonly string[],
): Promise<void> {
	if (instrumentIds.length === 0) return;
	// Held directly, or through a merger or demerger that led here.
	const reached = await sharesLeadingTo(instrumentIds);
	const accounts = await db.trades
		.unscope("default")
		.where({ isLive: true, instrumentId: { in: [...reached] } })
		.distinct()
		.pluck("accountId");
	for (const accountId of accounts) await bumpLedger(accountId);
	for (const listener of listeners) await listener();
	// Open screens read again once everything resting on the holdings has followed.
	for (const accountId of accounts)
		announceQuietly({ type: "ledger", accountId });
}

// The valuation asks here how holdings changed without a trade.
setHoldingEventSource((instrumentIds) => loadHoldingEvents(instrumentIds));
