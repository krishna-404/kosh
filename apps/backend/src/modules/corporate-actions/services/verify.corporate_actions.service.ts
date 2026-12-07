import { db } from "@backend/db/db";
import { isinsOf } from "@backend/modules/instruments/services/isin.instruments.service";
import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import {
	impliedFactor,
	readCredit,
} from "@connected-repo/corporate-actions/verify";
import {
	type ActionState,
	type Confirmation,
	type ConfirmationSource,
	HOLDING_ACTIONS,
	SOURCES_NEEDED,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import {
	heldGoingInto,
	holdingsChanged,
	loadBooks,
} from "./holdings.corporate_actions.service";
import { judgeSwap } from "./mergers.corporate_actions.service";
import {
	addDays,
	type Exchange,
	exchangeOf,
	fromCredits,
	fromHoldings,
	fromIsinChange,
	fromPrices,
	rupees,
	shown,
} from "./sources.corporate_actions.service";

// Before anything changes what someone holds, two sources must agree.
//
// An action applies by itself only when two independent sources agree on it
// and one of them is the market: NSE's announcement, its price file, or the
// share's new ISIN — or, for a share NSE does not list, BSE's price file and
// the new ISIN in it. A broker's credit and a holdings statement are one voice
// between them — the announcement and a broker's records of it being done in
// an account are the double confirmation; brokers' records alone never are.
// A settled holdings statement that shows the count without the action holds
// it back, whatever else agrees. A merger read from holdings counts once
// NSE's notice of the scheme falls when the old share stopped trading
// (`mergers`). On a share only BSE lists no announcement can be read, so a
// broker's credit with BSE's closes moving by a ratio that gives the credited
// count is the double confirmation (`readCredit`). Everything else waits in `review` for a superadmin, and is not
// counted. A row a superadmin has decided is never touched here.

const MARKET: readonly ConfirmationSource[] = [
	"nse_feed",
	"nse_prices",
	"nse_isin_change",
	"bse_prices",
	"bse_isin_change",
];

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
			"accountId",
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
			!verdict.terms &&
			verdict.state === row.state &&
			verdict.reason === row.stateReason &&
			sameConfirmations
		)
			continue;
		await db.corporateActions.where({ id: row.id }).update({
			state: verdict.state,
			stateReason: verdict.reason,
			confirmations: verdict.confirmations,
			...(verdict.terms ?? {}),
		});
		if (verdict.state !== row.state) {
			report.changed++;
			const holdingKind = (HOLDING_ACTIONS as readonly string[]).includes(
				verdict.terms?.actionType ?? row.actionType,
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
	/** What the sources settled about a share credit: its kind, real ex-date and ratio. */
	terms?: {
		actionType: "bonus" | "split";
		exDate: string;
		quantityFactor: string;
		confidence: "high";
	};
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
	const exchange = await exchangeOf(row.instrumentId);
	// A share credit nothing has explained yet; once read as a bonus or a
	// split it is checked below like any other.
	if (row.source === "evidence" && row.actionType === "share_credit")
		return judgeEvidence(row, factor, exchange);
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
	const price = await fromPrices(
		row.instrumentId,
		row.exDate,
		factor,
		exchange,
	);
	if (price.confirmation) found.push(price.confirmation);
	else if (price.note) notes.push(price.note);
	if (row.actionType !== "bonus") {
		const isin = await fromIsinChange(row.instrumentId, row.exDate, exchange);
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

/**
 * Shares a broker credited that no announcement explains. Retired once an
 * announcement turns up that does; otherwise only a superadmin can decide.
 */
async function judgeEvidence(
	row: Row,
	factor: number | null,
	exchange: Exchange,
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
	if (exchange === "bse") {
		const read = await readOnBse(row);
		if (read) return read;
	}
	const price =
		factor === null
			? null
			: await fromPrices(row.instrumentId, row.exDate, factor, exchange);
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

/**
 * A credit on a share only BSE lists: no announcement will ever explain it,
 * so BSE's closes in the weeks around it are the market's voice. When they
 * show one day that moved by exactly one ratio that gives the credited count,
 * that day is the ex-date and the credit a bonus — or a split, if the share
 * took a new ISIN that day. Null when they do not settle it.
 */
async function readOnBse(row: Row): Promise<Verdict | null> {
	if (!row.accountId) return null;
	const isins = await isinsOf(row.instrumentId);
	if (isins.length === 0) return null;
	const credit = await db.rawShareCredits
		.unscope("default")
		.where({
			isLive: true,
			accountId: row.accountId,
			isin: { in: isins },
			creditDate: row.exDate,
		})
		.select("quantity")
		.takeOptional();
	if (!credit) return null;
	const books = await loadBooks([row.accountId], { except: row.id });
	const held =
		heldGoingInto(books.get(row.accountId), row.exDate).get(row.instrumentId) ??
		0;
	const closes = await db.priceBars
		.where({
			instrumentId: row.instrumentId,
			source: "bse",
			barDate: { gte: addDays(row.exDate, -45), lte: addDays(row.exDate, 3) },
		})
		.order({ barDate: "ASC" })
		.select("barDate", "close");
	const reading = readCredit(
		held,
		held + Number(credit.quantity),
		closes.map((c) => ({ date: c.barDate, close: Number(c.close) })),
	);
	if (!reading) return null;
	const isin = await fromIsinChange(row.instrumentId, reading.exDate, "bse");
	return {
		state: "applies",
		reason: null,
		confirmations: [
			{
				source: "broker_credit",
				factor: reading.factor,
				detail: `A broker credited ${shown(Number(credit.quantity))} shares on ${row.exDate} to a holding of ${shown(held)}`,
			},
			{
				source: "bse_prices",
				factor: impliedFactor(reading.closeBefore, reading.closeOnExDate),
				detail: `Close ${rupees(reading.closeBefore)} → ${rupees(reading.closeOnExDate)} on ${reading.exDate} (${reading.ratio})`,
			},
			...(isin ? [isin] : []),
		],
		terms: {
			actionType: isin ? "split" : "bonus",
			exDate: reading.exDate,
			quantityFactor: String(reading.factor),
			confidence: "high",
		},
	};
}
