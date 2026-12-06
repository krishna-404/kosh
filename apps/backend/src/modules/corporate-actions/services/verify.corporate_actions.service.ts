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
	type ActionState,
	type Confirmation,
	type ConfirmationSource,
	HOLDING_ACTIONS,
	SOURCES_NEEDED,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import {
	type Book,
	heldGoingInto,
	holdingsChanged,
	loadBooks,
} from "./holdings.corporate_actions.service";
import { judgeSwap } from "./mergers.corporate_actions.service";

// Before anything changes what someone holds, two sources must agree.
//
// An action applies by itself only when two independent sources agree on it
// and one of them is the market: NSE's announcement, its price file, or the
// share's new ISIN. A broker's credit and a holdings statement are one voice
// between them — the announcement and a broker's records of it being done in
// an account are the double confirmation; brokers' records alone never are.
// A settled holdings statement that shows the count without the action holds
// it back, whatever else agrees. A merger read from holdings counts once
// NSE's notice of the scheme falls when the old share stopped trading
// (`mergers`). Everything else waits in `review` for a superadmin, and is not
// counted. A row a superadmin has decided is never touched here.

const MARKET: readonly ConfirmationSource[] = [
	"nse_feed",
	"nse_prices",
	"nse_isin_change",
];
const DAY_MS = 86_400_000;
/** Days after the ex-date by which a bonus's or split's shares are in every account. */
const SETTLED_DAYS = 30;
const addDays = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
const shown = (n: number): string => String(Math.round(n * 10_000) / 10_000);
const rupees = (n: number): string =>
	`₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * Kinds that change nothing everyone holds: kept for the record. A rights
 * issue or a buyback tender touches only those who took part (their own
 * subscription or sale); a bonus in preference shares or debentures leaves
 * the equity as it was.
 */
const RECORD_ONLY = new Set([
	"rights",
	"buyback",
	"bonus_other",
	"interest",
	"delisting",
	"agm",
]);

type Row = Awaited<ReturnType<typeof loadUndecided>>[number];

const loadUndecided = () =>
	db.corporateActions
		.where({ reviewedAt: null, source: { in: ["nse", "evidence", "user"] } })
		.select(
			"id",
			"instrumentId",
			"actionType",
			"exDate",
			"quantityFactor",
			"amountPerShare",
			"confidence",
			"source",
			"state",
			"stateReason",
			"confirmations",
			"counterpartInstrumentId",
		);

interface VerifyReport {
	/** Actions whose state changed. */
	changed: number;
	/** Of those, how many now apply. */
	nowApplying: number;
}

/** Check every undecided action against the sources there are. A system job, idempotent. */
export async function verifyActions(): Promise<VerifyReport> {
	const report: VerifyReport = { changed: 0, nowApplying: 0 };
	const rows = await loadUndecided();
	const moved = new Set<string>();

	for (const row of rows) {
		const verdict = await judge(row);
		const sameConfirmations =
			JSON.stringify(verdict.confirmations) ===
			JSON.stringify(row.confirmations);
		if (
			verdict.state === row.state &&
			verdict.reason === row.stateReason &&
			sameConfirmations
		)
			continue;
		await db.corporateActions.where({ id: row.id }).update({
			state: verdict.state,
			stateReason: verdict.reason,
			confirmations: verdict.confirmations,
		});
		if (verdict.state !== row.state) {
			report.changed++;
			const holdingKind = (HOLDING_ACTIONS as readonly string[]).includes(
				row.actionType,
			);
			if (verdict.state === "applies" && holdingKind) report.nowApplying++;
			// Holding kinds change everyone's books; a dividend changes what is due.
			if (holdingKind || row.actionType === "dividend")
				moved.add(row.instrumentId);
		}
	}
	await holdingsChanged([...moved]);
	return report;
}

interface Verdict {
	state: ActionState;
	reason: string | null;
	confirmations: Confirmation[];
}

async function judge(row: Row): Promise<Verdict> {
	const fromFeed: Confirmation[] =
		row.source === "nse" ? [{ source: "nse_feed" }] : [];

	if (row.actionType === "dividend") {
		// The exchange's word, then the person's: they confirm each dividend they were paid.
		const readable =
			row.confidence === "high" && Number(row.amountPerShare ?? 0) > 0;
		return readable
			? { state: "applies", reason: null, confirmations: fromFeed }
			: {
					state: "review",
					reason: "Kosh could not read the amount per share",
					confirmations: fromFeed,
				};
	}
	if (RECORD_ONLY.has(row.actionType))
		return {
			state: "info",
			reason: "Changes nothing held: kept for the record",
			confirmations: fromFeed,
		};

	const factor =
		row.quantityFactor === null ? null : Number(row.quantityFactor);
	// A merger read from an account's holdings: NSE's notice of the scheme counts it.
	if (row.actionType === "merger" && row.source === "evidence")
		return judgeSwap(row);
	// A demerger read from one account keeps what it found: the reviewer checks it.
	if (row.actionType === "demerger" && row.source === "evidence")
		return {
			state: "review",
			reason: row.stateReason,
			confirmations: row.confirmations,
		};
	if (row.actionType === "merger" || row.actionType === "demerger")
		return {
			state: "review",
			reason:
				"Needs the terms: the other company, the ratio and the share of cost",
			confirmations: fromFeed,
		};
	if (row.source === "evidence") return judgeEvidence(row, factor);
	if (!(HOLDING_ACTIONS as readonly string[]).includes(row.actionType))
		return {
			state: "review",
			reason: `A ${row.actionType.replace(/_/g, " ")}: needs a reviewer`,
			confirmations: fromFeed,
		};
	if (factor === null || !(factor > 0) || row.confidence !== "high")
		return {
			state: "review",
			reason: "Kosh could not read the ratio",
			confirmations: fromFeed,
		};

	const found: Confirmation[] = [...fromFeed];
	const notes: string[] = [];
	const price = await fromPrices(row.instrumentId, row.exDate, factor);
	if (price.confirmation) found.push(price.confirmation);
	else if (price.note) notes.push(price.note);
	if (row.actionType !== "bonus") {
		const isin = await fromIsinChange(row.instrumentId, row.exDate);
		if (isin) found.push(isin);
	}
	const event: HoldingEvent = {
		instrumentId: row.instrumentId,
		date: row.exDate,
		factor,
		counterpartId: null,
		keep: false,
		costFraction: 1,
	};
	const credit = await fromCredits(row, event);
	if (credit) found.push(credit);
	const holdings = await fromHoldings(row, event);
	if (holdings.confirmation) found.push(holdings.confirmation);
	if (holdings.contradiction)
		return {
			state: "review",
			reason: `A broker's records disagree: ${holdings.contradiction}`,
			confirmations: found,
		};

	return decide(found, notes);
}

function decide(found: Confirmation[], notes: string[]): Verdict {
	const sources = new Set(found.map((c) => c.source));
	const market = [...sources].some((s) => MARKET.includes(s));
	if (sources.size >= SOURCES_NEEDED && market)
		return { state: "applies", reason: null, confirmations: found };
	const why =
		sources.size === 0
			? "No source confirms it yet"
			: !market
				? "Only a broker's records confirm it: needs the exchange or a reviewer"
				: "Waiting for a second source";
	return {
		state: "review",
		reason: [why, ...notes].join(". "),
		confirmations: found,
	};
}

// ─── The sources ────────────────────────────────────────────────────────

/** The close before the ex-date and on it, from NSE's own daily files. */
async function fromPrices(
	instrumentId: string,
	exDate: string,
	factor: number,
): Promise<{ confirmation: Confirmation | null; note: string | null }> {
	const before = await db.priceBars
		.where({
			instrumentId,
			source: "nse",
			barDate: { lt: exDate, gte: addDays(exDate, -10) },
		})
		.order({ barDate: "DESC" })
		.select("barDate", "close")
		.takeOptional();
	const on = await db.priceBars
		.where({
			instrumentId,
			source: "nse",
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
				source: "nse_prices",
				factor: impliedFactor(a, b),
				detail,
			},
			note: null,
		};
	const implied = impliedFactor(a, b);
	return {
		confirmation: null,
		note: `NSE's prices do not show ×${shown(factor)} (${detail}${implied ? `, ×${shown(implied)}` : ""})`,
	};
}

/** NSE's file gave the share a new ISIN on the ex-date: its face value changed that day. */
async function fromIsinChange(
	instrumentId: string,
	exDate: string,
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
				source: "nse_isin_change",
				detail: `ISIN ${alias.alias} gave way to a new one on ${alias.validTo}`,
			}
		: null;
}

/** A broker credited the new shares the action creates, without a trade. */
async function fromCredits(
	row: Row,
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
async function fromHoldings(
	row: Row,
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

/**
 * Shares a broker credited that no announcement explains. Retired once an
 * announcement turns up that does; otherwise only a superadmin can decide.
 */
async function judgeEvidence(
	row: Row,
	factor: number | null,
): Promise<Verdict> {
	const credit: Confirmation[] = [{ source: "broker_credit", factor }];
	const explained = await db.corporateActions
		.where({
			instrumentId: row.instrumentId,
			source: { in: ["nse", "superadmin"] },
			exDate: { gte: addDays(row.exDate, -45), lte: addDays(row.exDate, 3) },
			state: { in: ["applies", "review"] },
			quantityFactor: { not: null },
		})
		.select("exDate", "rawText", "quantityFactor");
	const match = explained.find(
		(a) =>
			factor !== null && Math.abs(Number(a.quantityFactor) / factor - 1) < 0.02,
	);
	if (match)
		return {
			state: "rejected",
			reason: `Explained by the announcement on ${match.exDate}: ${match.rawText}`,
			confirmations: credit,
		};
	const price =
		factor === null
			? null
			: await fromPrices(row.instrumentId, row.exDate, factor);
	if (price?.confirmation)
		return {
			state: "review",
			reason:
				"A broker's credit, and NSE's prices agree; no announcement found — confirm the date and the kind",
			confirmations: [...credit, price.confirmation],
		};
	return {
		state: "review",
		reason:
			factor === null
				? "A broker credited shares of a company Kosh saw none held of: a demerger, an allotment or a transfer?"
				: "A broker credited shares no announcement explains",
		confirmations: credit,
	};
}
