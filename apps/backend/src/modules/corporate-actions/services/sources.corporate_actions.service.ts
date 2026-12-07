import { db } from "@backend/db/db";
import { isinsOf } from "@backend/modules/instruments/services/isin.instruments.service";
import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import {
	creditConfirms,
	holdingsConfirm,
	impliedFactor,
	priceConfirms,
} from "@connected-repo/corporate-actions/verify";
import {
	type Confirmation,
	HOLDING_ACTIONS,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import {
	type Book,
	heldGoingInto,
	loadBooks,
} from "./holdings.corporate_actions.service";

// What each source shows about an action, for `verify` to weigh: the
// exchange's closes and ISIN changes, brokers' share credits and holdings
// statements. Each says whether it points to the action's factor; none
// decides anything.

/** The action being checked. */
interface ActionRow {
	id: string;
	instrumentId: string;
	exDate: string;
}

/** The exchange whose files speak for a share: BSE's only for one NSE does not list. */
export type Exchange = "nse" | "bse";
export const exchangeOf = async (instrumentId: string): Promise<Exchange> =>
	(await db.instruments.find(instrumentId).select("priceSource"))
		.priceSource === "bse"
		? "bse"
		: "nse";
const EXCHANGE_NAME: Record<Exchange, string> = { nse: "NSE", bse: "BSE" };
const DAY_MS = 86_400_000;
/** Days after the ex-date by which a bonus's or split's shares are in every account. */
const SETTLED_DAYS = 30;
export const addDays = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
export const shown = (n: number): string =>
	String(Math.round(n * 10_000) / 10_000);
export const rupees = (n: number): string =>
	`₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** The close before the ex-date and on it, from the exchange's own daily files. */
export async function fromPrices(
	instrumentId: string,
	exDate: string,
	factor: number,
	exchange: Exchange,
): Promise<{ confirmation: Confirmation | null; note: string | null }> {
	const before = await db.priceBars
		.where({
			instrumentId,
			source: exchange,
			barDate: { lt: exDate, gte: addDays(exDate, -10) },
		})
		.order({ barDate: "DESC" })
		.select("barDate", "close")
		.takeOptional();
	const on = await db.priceBars
		.where({
			instrumentId,
			source: exchange,
			barDate: { gte: exDate, lte: addDays(exDate, 7) },
		})
		.order({ barDate: "ASC" })
		.select("barDate", "close")
		.takeOptional();
	if (!before || !on) return { confirmation: null, note: null };
	const a = Number(before.close);
	const b = Number(on.close);
	const detail = `Close ${rupees(a)} on ${before.barDate} → ${rupees(b)} on ${on.barDate}`;
	if (priceConfirms(factor, a, b))
		return {
			confirmation: {
				source: `${exchange}_prices`,
				factor: impliedFactor(a, b),
				detail,
			},
			note: null,
		};
	const implied = impliedFactor(a, b);
	return {
		confirmation: null,
		note: `${EXCHANGE_NAME[exchange]}'s prices do not show ×${shown(factor)} (${detail}${implied ? `, ×${shown(implied)}` : ""})`,
	};
}

/** The exchange's file gave the share a new ISIN on the ex-date: its face value changed that day. */
export async function fromIsinChange(
	instrumentId: string,
	exDate: string,
	exchange: Exchange,
): Promise<Confirmation | null> {
	const alias = await db.instrumentAliases
		.where({
			instrumentId,
			aliasKind: "old_isin",
			validTo: { gte: addDays(exDate, -3), lte: addDays(exDate, 3) },
		})
		.select("alias", "validTo")
		.takeOptional();
	return alias
		? {
				source: `${exchange}_isin_change`,
				detail: `ISIN ${alias.alias} gave way to a new one on ${alias.validTo}`,
			}
		: null;
}

/** A broker credited the new shares the action creates, without a trade. */
export async function fromCredits(
	row: ActionRow,
	event: HoldingEvent,
): Promise<Confirmation | null> {
	const isins = await isinsOf(row.instrumentId);
	if (isins.length === 0) return null;
	const credits = await db.rawShareCredits
		.unscope("default")
		.where({
			isLive: true,
			isin: { in: isins },
			creditDate: {
				gte: addDays(row.exDate, -3),
				lte: addDays(row.exDate, 45),
			},
		})
		.select("accountId", "creditDate", "quantity");
	if (credits.length === 0) return null;
	const books = await loadBooks([...new Set(credits.map((c) => c.accountId))], {
		except: row.id,
	});
	for (const c of credits) {
		const heldBefore =
			heldGoingInto(books.get(c.accountId), row.exDate).get(row.instrumentId) ??
			0;
		const quantity = Number(c.quantity);
		if (
			creditConfirms(event.factor, row.exDate, {
				date: c.creditDate,
				heldBefore,
				quantity,
			})
		)
			return {
				source: "broker_credit",
				factor: (heldBefore + quantity) / heldBefore,
				detail: `A broker credited ${shown(quantity)} shares on ${c.creditDate} to a holding of ${shown(heldBefore)}`,
			};
	}
	return null;
}

/**
 * Holdings statements after the ex-date: one that shows the count the action
 * predicts (and not the count without it) confirms it; one that shows the
 * count without it (and not with it), once any credit would have arrived,
 * disagrees.
 */
export async function fromHoldings(
	row: ActionRow,
	event: HoldingEvent,
): Promise<{
	confirmation: Confirmation | null;
	contradiction: string | null;
}> {
	const none = { confirmation: null, contradiction: null };
	const isins = await isinsOf(row.instrumentId);
	if (isins.length === 0) return none;
	// Up to the next action on the share: past it, a statement speaks for that one too.
	const next = await db.corporateActions
		.where({
			instrumentId: row.instrumentId,
			exDate: { gt: row.exDate },
			actionType: { in: [...HOLDING_ACTIONS] },
			state: { not: "rejected" },
		})
		.order({ exDate: "ASC" })
		.select("exDate")
		.takeOptional();
	const snapshots = await db.rawHoldingsSnapshots
		.unscope("default")
		.where({
			isLive: true,
			isin: { in: isins },
			asOf: { gte: row.exDate, ...(next ? { lt: next.exDate } : {}) },
		})
		.select("accountId", "asOf", "quantity");
	if (snapshots.length === 0) return none;
	const books = await loadBooks(
		[...new Set(snapshots.map((s) => s.accountId))],
		{ except: row.id },
	);
	let confirmation: Confirmation | null = null;
	let contradiction: string | null = null;
	for (const s of snapshots) {
		const book = books.get(s.accountId) as Book;
		const next = addDays(s.asOf, 1);
		const without = heldGoingInto(book, next).get(row.instrumentId) ?? 0;
		const withIt =
			heldGoingInto({ ...book, events: [...book.events, event] }, next).get(
				row.instrumentId,
			) ?? 0;
		const reported = Number(s.quantity);
		if (!confirmation && holdingsConfirm(withIt, without, reported))
			confirmation = {
				source: "holdings",
				factor: without > 0 ? reported / without : null,
				detail: `A holdings statement on ${s.asOf} shows ${shown(reported)}, not ${shown(without)}`,
			};
		if (
			!contradiction &&
			s.asOf >= addDays(row.exDate, SETTLED_DAYS) &&
			holdingsConfirm(without, withIt, reported)
		)
			contradiction = `a holdings statement on ${s.asOf} shows ${shown(reported)}, the count without it (${shown(withIt)} with it)`;
	}
	return { confirmation, contradiction };
}
