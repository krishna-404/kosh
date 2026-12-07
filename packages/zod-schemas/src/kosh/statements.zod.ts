import { z } from "zod";
import { cashFlowClassificationZod, tradeSideZod } from "../enums.zod.js";

/**
 * Statements, the ledger they produce and the questions they raise — the
 * contract between the backend and the account page
 * (docs/kosh/06-build-plan.md, phase 3).
 *
 * Amounts are decimal strings in rupees; dates are YYYY-MM-DD; moments are
 * epoch milliseconds.
 */

export const STATEMENT_KINDS = ["tradebook", "ledger", "holdings", "dividends", "tax_pnl"] as const;
export const statementKindZod = z.enum(STATEMENT_KINDS);
export type StatementKind = z.infer<typeof statementKindZod>;

// ─── Uploading ──────────────────────────────────────────────────────────

/** A file as picked in the browser. Nobody says what kind it is — Kosh works that out. */
export const statementUploadZod = z.object({
	accountId: z.string(),
	fileName: z.string().trim().min(1).max(255),
	/** The file's bytes, base64. Statements are small; 12 MB is far above any real one. */
	contentBase64: z.string().min(1).max(16_000_000),
	/** For a holdings statement whose date is not written in the file. */
	asOf: z.iso.date().optional(),
});
export type StatementUpload = z.infer<typeof statementUploadZod>;

/** A stretch of days, both ends included. */
const stretchZod = z.object({ from: z.string(), to: z.string() });

export const PREVIEW_PROBLEMS = [
	"unreadable", // not a CSV or XLSX Kosh can open
	"unrecognised", // opened, but not a statement Kosh knows
	"unsupported", // recognised, but not read yet (e.g. dividend statements)
	"wrong_broker", // a statement from another broker than the account's
	"already_uploaded", // this exact file is already in
	"nothing_new", // every line is already in from other files
	"has_errors", // lines Kosh could not read, or the balances do not add up
	"needs_date", // a holdings statement that does not say what day it is for
] as const;

const previewRowZod = z.object({
	/** The broker's own reference, or the line's number in the file. */
	ref: z.string(),
	date: z.string().nullable(),
	text: z.string(),
	/** Signed for money lines (+ into the account); the trade's value for trades. */
	amount: z.string().nullable(),
	/** `question`: new, but Kosh will ask what it was. */
	status: z.enum(["new", "duplicate", "question"]),
});

export const statementPreviewZod = z.object({
	fileName: z.string(),
	detected: z.object({ broker: z.string(), kind: statementKindZod }).nullable(),
	/** True only when the whole file can go in as one. */
	canApply: z.boolean(),
	problem: z
		.object({ code: z.enum(PREVIEW_PROBLEMS), message: z.string() })
		.nullable(),
	summary: z.object({
		total: z.number().int(),
		new: z.number().int(),
		duplicate: z.number().int(),
		error: z.number().int(),
		/** New lines Kosh will ask about once they are in. */
		questions: z.number().int(),
		/** Of the duplicates, trades or ledger lines already in under other ids or words: another export of them. */
		sameElsewhere: z.number().int().optional(),
	}),
	span: stretchZod.nullable(),
	/**
	 * The dates the file says it was downloaded for (the title above its
	 * table), whether or not anything happened in them. Null when it says none
	 * (a CSV). For a file already in, the dates it came in with.
	 */
	covers: stretchZod.nullable(),
	/** Lines that could not be read (first 50). */
	errors: z.array(z.object({ row: z.number().int(), message: z.string() })),
	/** The first lines, each with what will happen to it. */
	rows: z.array(previewRowZod),
	moreRows: z.number().int(),
	/** When this file, or all of its lines, came in before. */
	previous: z.object({ fileName: z.string(), at: z.number() }).nullable(),
});
export type StatementPreview = z.infer<typeof statementPreviewZod>;

export const statementAppliedZod = z.object({
	batchId: z.string(),
	added: z.number().int(),
	duplicates: z.number().int(),
	questions: z.number().int(),
});

export const uploadZod = z.object({
	batchId: z.string(),
	fileName: z.string().nullable(),
	kind: z.string(),
	broker: z.string().nullable(),
	status: z.enum(["applied", "retracted"]),
	at: z.number(),
	byName: z.string(),
	byMe: z.boolean(),
	added: z.number().int(),
	span: stretchZod.nullable(),
	/** The dates the file says it was downloaded for; null when it says none. */
	covers: stretchZod.nullable(),
	/** The caller may undo it: an owner any upload, an editor their own. */
	canUndo: z.boolean(),
	/** Why not, when they could in principle (an editor looking at someone else's). */
	undoBlocked: z.string().nullable(),
});
export type Upload = z.infer<typeof uploadZod>;

// ─── How complete the history is ────────────────────────────────────────

/** The files the plan asks for, as the person downloads them. */
export const PLAN_FILES = ["ledger", "tradebook", "tax_pnl", "holdings"] as const;
export type PlanFile = (typeof PLAN_FILES)[number];

/**
 * Why a file is asked for:
 * `missing` — nothing is in for that stretch;
 * `partly` — lines are missing inside a stretch otherwise in;
 * `since` — nothing since the newest file: bring it up to date;
 * `before` — the ledger starts with money already in, so the time before is needed;
 * `fno` — the ledger shows F&O that year (optional: what made it up);
 * `holdings` — no holdings statement yet (optional: Kosh's check).
 */
export const PLAN_REASONS = ["missing", "partly", "since", "before", "fno", "holdings"] as const;

export const planStepZod = z.object({
	file: z.enum(PLAN_FILES),
	from: z.string(),
	to: z.string(),
	why: z.enum(PLAN_REASONS),
	/** Not needed for true returns. */
	optional: z.boolean(),
});
export type PlanStep = z.infer<typeof planStepZod>;

export const PLAN_LEDGER_STATES = ["in", "partly", "missing"] as const;
export const PLAN_TRADEBOOK_STATES = ["in", "missing", "not_needed", "unknown"] as const;
export const PLAN_TAX_PNL_STATES = ["in", "wanted", "not_needed"] as const;

export const planYearZod = z.object({
	/** The financial year's first calendar year: 2021 is FY 2021-22 (1 Apr 2021 to 31 Mar 2022). */
	year: z.number().int(),
	/** The days of it that count: from the account's first day, up to today. */
	from: z.string(),
	to: z.string(),
	ledger: z.object({
		state: z.enum(PLAN_LEDGER_STATES),
		/** Stretches inside the year no ledger covers, or where the balance jumps. */
		missing: z.array(stretchZod),
	}),
	tradebook: z.object({
		/** `unknown`: the ledger for the year is not all in, so Kosh can't tell yet. */
		state: z.enum(PLAN_TRADEBOOK_STATES),
		/** Months (YYYY-MM) the ledger shows shares being paid for with no tradebook covering them. */
		months: z.array(z.string()),
		/** Sales counted from the year's Tax P&L until a tradebook covers their days. */
		salesFromTaxPnl: z.number().int(),
	}),
	/** `wanted`: the ledger shows F&O that year and no Tax P&L is in. */
	taxPnl: z.enum(PLAN_TAX_PNL_STATES),
});
export type PlanYear = z.infer<typeof planYearZod>;

export const planZod = z.object({
	/** Oldest first, from the account's first day to today. */
	years: z.array(planYearZod),
	/** What to download next: the needed files first, oldest first; then the optional ones. */
	next: z.array(planStepZod),
	/** The newest day the ledger and the tradebook reach. */
	ledgerTo: z.string().nullable(),
	tradebookTo: z.string().nullable(),
});
export type Plan = z.infer<typeof planZod>;

export const historyZod = z.object({
	ledger: z
		.object({
			from: z.string(),
			to: z.string(),
			lines: z.number().int(),
			/** Balance in the account before the first line Kosh has; "0.00" when it starts from nothing. */
			openingBalance: z.string(),
			openingExplained: z.boolean(),
			/** Stretches where the running balance jumps: lines are missing in between. */
			gaps: z.array(z.object({ after: z.string(), before: z.string(), missing: z.string() })),
		})
		.nullable(),
	trades: z
		.object({
			from: z.string(),
			to: z.string(),
			count: z.number().int(),
			/** Months the ledger shows trades settling but no tradebook covers. */
			missingMonths: z.array(z.string()),
		})
		.nullable(),
	holdings: z.object({ asOf: z.string(), lines: z.number().int() }).nullable(),
	/** What is in, year by year, and which files to download next. */
	plan: planZod,
	/** Everything needed for true returns is in, from the account's first day to today. */
	complete: z.boolean(),
});
export type History = z.infer<typeof historyZod>;

// ─── Questions ──────────────────────────────────────────────────────────

/** The plain-words answers to "what was this line?" */
export const LINE_ANSWERS = [
	"external_deposit",
	"external_withdrawal",
	"charge",
	"interest",
	"trade_settlement",
	"fno",
	"other_internal",
] as const satisfies readonly z.infer<typeof cashFlowClassificationZod>[];
export const lineAnswerZod = z.enum(LINE_ANSWERS);
export type LineAnswer = z.infer<typeof lineAnswerZod>;

const accountRefZod = z.object({ id: z.string(), label: z.string() });

const flowRefZod = z.object({
	flowId: z.string(),
	account: accountRefZod,
	date: z.string(),
	amount: z.string(),
});

export const questionZod = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("ledger_line"),
		id: z.string(),
		account: accountRefZod,
		canAnswer: z.boolean(),
		lineId: z.string(),
		date: z.string(),
		narration: z.string(),
		/** Signed: + came into the account, − left it. */
		amount: z.string(),
	}),
	z.object({
		kind: z.literal("opening_balance"),
		id: z.string(),
		account: accountRefZod,
		canAnswer: z.boolean(),
		date: z.string(),
		amount: z.string(),
	}),
	z.object({
		kind: z.literal("missing_isin"),
		id: z.string(),
		account: accountRefZod,
		canAnswer: z.boolean(),
		rawTradeId: z.string(),
		date: z.string(),
		symbol: z.string(),
		side: tradeSideZod,
		quantity: z.string(),
		price: z.string(),
	}),
	/** The broker's holdings statement and Kosh's own working disagree. */
	z.object({
		kind: z.literal("holding_mismatch"),
		id: z.string(),
		account: accountRefZod,
		canAnswer: z.boolean(),
		instrumentId: z.string().nullable(),
		symbol: z.string(),
		asOf: z.string(),
		/** What Kosh works out from the trades. */
		expected: z.string(),
		/** What the statement says. */
		reported: z.string(),
		/**
		 * When the statement shows a whole multiple (or fraction) of what Kosh
		 * expects, the likely cause is a split or bonus Kosh does not know of:
		 * one share became this many.
		 */
		likelyFactor: z.number().nullable(),
		/**
		 * Kosh's team has a split, bonus or merger on this share under review:
		 * the difference may close once it is decided. Nothing for the person to do.
		 */
		beingChecked: z.boolean(),
		/**
		 * A buyback, or an open or delisting offer, NSE announced on this share
		 * before the statement: what it paid a share and when. The likely reason
		 * the statement shows fewer.
		 */
		offer: z
			.object({
				kind: z.enum(["buyback", "offer"]),
				date: z.string(),
				price: z.number().nullable(),
			})
			.nullable(),
		/**
		 * The ledger shows this share — or one that became it in a merger —
		 * leaving the demat for a sale (a DP charge) on a day no uploaded
		 * tradebook has a sale of it: the likely reason the statement shows
		 * fewer. The newest such day, and the share as the ledger names it.
		 */
		untradedSale: z.object({ symbol: z.string(), date: z.string() }).nullable(),
	}),
	z.object({
		kind: z.literal("transfer"),
		id: z.string(),
		/** The account the question is filed under (where the money arrived). */
		account: accountRefZod,
		canAnswer: z.boolean(),
		out: flowRefZod,
		in: flowRefZod,
	}),
]);
export type Question = z.infer<typeof questionZod>;

export const questionListInputZod = z.object({ accountId: z.string().optional() });

// ─── The ledger, as read ────────────────────────────────────────────────

export const cashFlowRowZod = z.object({
	id: z.string(),
	date: z.string(),
	/** Signed: + into the account, − out of it. */
	amount: z.string(),
	classification: cashFlowClassificationZod,
	narration: z.string().nullable(),
	/** Kosh worked it out, someone answered a question, or it stands for the opening balance. */
	source: z.enum(["rule", "answer", "opening_balance"]),
	/** Paired with money moving in another account — the same money, not new money. */
	transfer: z
		.object({ linkId: z.string(), otherAccount: accountRefZod.nullable() })
		.nullable(),
});
export type CashFlowRow = z.infer<typeof cashFlowRowZod>;

export const ledgerPageInputZod = z.object({
	accountId: z.string(),
	/** `external`: only money in and out; `all`: every line. */
	show: z.enum(["external", "all"]).default("external"),
	/** Rows before this date-and-id cursor. */
	before: z.string().optional(),
	limit: z.number().int().min(1).max(200).default(100),
});

export const cashFlowPageZod = z.object({
	rows: z.array(cashFlowRowZod),
	nextBefore: z.string().nullable(),
	totals: z.object({ in: z.string(), out: z.string() }),
});

export const tradeRowZod = z.object({
	id: z.string(),
	date: z.string(),
	symbol: z.string(),
	isin: z.string().nullable(),
	side: tradeSideZod,
	quantity: z.string(),
	price: z.string(),
	value: z.string(),
});

export const tradePageZod = z.object({
	rows: z.array(tradeRowZod),
	nextBefore: z.string().nullable(),
	total: z.number().int(),
});

// ─── Corporate actions ──────────────────────────────────────────────────
// Decided centrally: see `corporate_actions.zod.ts`.

// ─── A sale paid to the bank ────────────────────────────────────────────

/** How shares left the account for money paid straight to the holder's bank. */
export const TENDER_KINDS = ["buyback", "offer"] as const;
export const tenderKindZod = z.enum(TENDER_KINDS);
export type TenderKind = z.infer<typeof tenderKindZod>;

/**
 * "These shares went in a buyback (or an open or delisting offer)": a sale
 * at the offer's price, its money paid to the bank, recorded by the person.
 */
export const recordTenderInputZod = z.object({
	accountId: z.string(),
	instrumentId: z.string(),
	kind: tenderKindZod,
	date: z.iso.date(),
	quantity: z.number().int().positive(),
	price: z.number().positive().max(10_000_000),
});
export type RecordTenderInput = z.infer<typeof recordTenderInputZod>;
