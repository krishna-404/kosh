import { classifyDhanLedgerLine } from "./dhan/ledger-classifier.js";
import type { LedgerClassification, LedgerLine } from "./rows.js";
import { classifyZerodhaLedgerLine } from "./zerodha/ledger-classifier.js";

// Each broker's rules for its own ledger lines, by broker — so a line stored
// long ago can be read again by the rules as they are now. Pure.

const BY_BROKER: Partial<Record<string, (line: LedgerLine) => LedgerClassification>> = {
	zerodha: classifyZerodhaLedgerLine,
	dhan: classifyDhanLedgerLine,
};

/** The rules for a broker's ledger lines; null for one Kosh has none for (its own layout, say). */
export const ledgerClassifierFor = (broker: string): ((line: LedgerLine) => LedgerClassification) | null =>
	BY_BROKER[broker] ?? null;

/** A stored line's raw row, when it is a broker's ledger line as the parsers read it. */
export const isLedgerLine = (row: Record<string, unknown>): row is Record<string, unknown> & LedgerLine =>
	typeof row.particulars === "string" && typeof row.voucherType === "string";
