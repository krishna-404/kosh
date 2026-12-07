import type {
	CashFlowClassification,
	ChargeType,
	Exchange,
	TradeSide,
} from "@connected-repo/zod-schemas/enums.zod";

/**
 * The rows every source is turned into — a broker's statement file, Kosh's
 * own layout, or a broker's API. Each source's parser produces these; the
 * import pipeline only ever sees these. Named for what they are, not for
 * the first broker that produced them.
 */

// ─── Trades ─────────────────────────────────────────────────────────────

/** One fill. `brokerTradeId` is the dedupe key; `brokerOrderId` groups fills. */
export interface TradeRow {
	symbol: string;
	/**
	 * Null when the file leaves the column blank — observed on real exports
	 * for fresh listings/SME scrips. The row is still a valid trade; the
	 * import pipeline's referential tier resolves the instrument by symbol
	 * or raises a mapping prompt. Only a MALFORMED non-empty ISIN is a row
	 * error.
	 */
	isin: string | null;
	/** YYYY-MM-DD */
	tradeDate: string;
	exchange: Exchange;
	segment: string;
	series: string;
	side: TradeSide;
	auction: boolean;
	/** Decimal strings — never floats; DB stores NUMERIC. */
	quantity: string;
	price: string;
	brokerTradeId: string;
	brokerOrderId: string;
	/**
	 * Verbatim `order_execution_time` (YYYY-MM-DDTHH:MM:SS, exchange-local
	 * IST, no offset in the file). Timezone attribution happens at ingest
	 * against the exchange calendar — not here.
	 */
	executedAt: string | null;
	/**
	 * The broker's own number for the share, prefixed with the broker and
	 * segment (`dhan:NSE_EQ:16675`). It survives a change of ISIN, so two
	 * ISINs under one number are one share.
	 */
	brokerSecurityId?: string | null;
}

/**
 * Shares a broker credited without a trade — a bonus, a split's new shares,
 * a merger's new company, an IPO allotment, a transfer in. Never a purchase:
 * kept as evidence that a corporate action happened (and how big it was).
 */
export interface ShareCreditRow {
	isin: string | null;
	symbol: string;
	/** YYYY-MM-DD the shares arrived. */
	date: string;
	exchange: Exchange | null;
	/** Decimal string, > 0. */
	quantity: string;
	/** Stays the same however often the broker is asked. */
	brokerRef: string;
	brokerSecurityId: string | null;
}

export interface TradebookMeta {
	tradeDateSpan: { from: string; to: string } | null;
	segments: string[];
	/** Shares credited without a trade, when the source reports them. Evidence, never trades. */
	credits?: ShareCreditRow[];
}

// ─── Ledger ─────────────────────────────────────────────────────────────

/** One line of a cash ledger. Opening and closing balances go in `LedgerMeta`, not here. */
export interface LedgerLine {
	/** 1-based data-row index in the file (anchors included in numbering). */
	row: number;
	particulars: string;
	/** YYYY-MM-DD */
	postingDate: string;
	costCenter: string;
	voucherType: string;
	/** Decimal strings at the file's native 6dp precision. */
	debit: string;
	credit: string;
	netBalance: string;
}

export interface LedgerMeta {
	openingBalance: string | null;
	closingBalance: string | null;
	postingDateSpan: { from: string; to: string } | null;
	voucherTypes: string[];
}

/** What a ledger line is, as a broker's rule engine reads it. */
export interface LedgerClassification {
	classification: CashFlowClassification | null;
	confidence: "high" | "low";
	chargeType?: ChargeType;
	/** Broker/bank reference ids captured from the narration, for dedupe. */
	reference?: string;
	/** Trading symbol named by the narration (e.g. DP charges). */
	symbol?: string;
	/** Which rule fired — versioned audit trail for the classification event. */
	rule: string;
}

// ─── F&O, a year at a time ──────────────────────────────────────────────

/**
 * One line of what F&O did in a year, as a broker's tax report states it: a
 * contract's realised profit or loss, or one kind of charge. The ledger has
 * the money day by day; this says what made it up.
 */
export interface FnoResultRow {
	/** 1-based row in the sheet. */
	row: number;
	section: "option" | "future" | "charge";
	/** The contract ("NIFTY2461323400PE"), or for a charge its kind (`brokerage`, `stt`…). */
	symbol: string;
	/** What the contract is on ("NIFTY"); null for a charge, or a name Kosh can't read. */
	underlying: string | null;
	quantity: string | null;
	buyValue: string | null;
	sellValue: string | null;
	/** Decimal string. A contract: its realised profit (− a loss). A charge: what it cost (+). */
	amount: string;
}

export interface FnoYearMeta {
	/** The period the report covers, YYYY-MM-DD. A year so far ends before 31 March. */
	from: string | null;
	to: string | null;
}

// ─── Shares sold, a year at a time ──────────────────────────────────────

/**
 * One exit of shares as a broker's tax report lists it: what was sold, when
 * it was bought and sold, how many and for how much. Several rows can share
 * an exit day (one per buy the sale took).
 */
export interface EquityExitRow {
	/** 1-based row in the sheet. */
	row: number;
	/** Bought and sold the same day, or held a short or a long time. */
	section: "intraday" | "short_term" | "long_term";
	symbol: string;
	isin: string | null;
	/** YYYY-MM-DD */
	entryDate: string;
	exitDate: string;
	/** Decimal strings. */
	quantity: string;
	buyValue: string;
	sellValue: string;
}

// ─── Holdings ───────────────────────────────────────────────────────────

/** What the broker says is held: the cross-check, never the source of positions. */
export interface HoldingRow {
	/** 1-based index among the data rows. */
	row: number;
	symbol: string;
	isin: string | null;
	/**
	 * Everything held: available + discrepant + pledged. ("Long term" is a
	 * part of available, not in addition to it.)
	 */
	quantity: string;
	averagePrice: string | null;
	/** The broker's own previous close, when the file gives one. */
	previousClose: string | null;
	/** The sector the broker files the share under ("IT", "FMCG"), when it says. */
	sector: string | null;
}

export interface HoldingsMeta {
	/** The date the statement is for, when the file states it. YYYY-MM-DD. */
	asOf: string | null;
}
