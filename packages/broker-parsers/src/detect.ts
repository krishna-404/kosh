import { findHeaderRow, type Sheet } from "./table.js";

/**
 * Recognise a statement from its contents, so nobody has to say what kind
 * of file they are uploading. Each rule is the set of header columns that
 * only that export has; the first sheet that carries one wins.
 *
 * Adding a broker or an export = adding a rule here and a parser beside it.
 */
/** `template` is Kosh's own layout, for an account at any broker. */
export type DetectedBroker = "zerodha" | "template";
export type DetectedKind = "tradebook" | "ledger" | "holdings" | "dividends" | "tax_pnl";

export interface DetectedStatement {
	broker: DetectedBroker;
	kind: DetectedKind;
	/** Which sheet the statement is on. */
	sheet: string;
}

interface Rule {
	broker: DetectedBroker;
	kind: DetectedKind;
	/** Normalised header cells that must all be present in one row. */
	header: readonly string[];
}

const RULES: readonly Rule[] = [
	// Header cells are compared normalised (`normaliseCell`): Console's CSV says
	// `trade_date`, its spreadsheet "Trade Date" — both read as "trade date".
	{
		broker: "zerodha",
		kind: "tradebook",
		header: ["symbol", "isin", "trade date", "trade type", "quantity", "price", "trade id"],
	},
	{
		broker: "zerodha",
		kind: "ledger",
		header: ["particulars", "posting date", "voucher type", "debit", "credit", "net balance"],
	},
	// Console's Tax P&L: the first sheet lists every exit with its entry. Before
	// the dividend rule, because the same workbook carries a dividends sheet.
	{
		broker: "zerodha",
		kind: "tax_pnl",
		header: ["symbol", "entry date", "exit date", "quantity", "buy value", "sell value", "profit"],
	},
	{
		broker: "zerodha",
		kind: "dividends",
		header: ["symbol", "isin", "ex-date", "quantity", "dividend per share", "net dividend amount"],
	},
	{
		broker: "zerodha",
		kind: "holdings",
		header: ["symbol", "isin", "quantity available", "average price"],
	},
	// Kosh's own layout (see template/template.ts) — after every broker's, so a
	// real export is never mistaken for it.
	{ broker: "template", kind: "tradebook", header: ["date", "type", "symbol", "isin", "quantity", "price"] },
	{ broker: "template", kind: "ledger", header: ["date", "description", "money in", "money out", "balance"] },
];

export function detectStatement(sheets: readonly Sheet[]): DetectedStatement | null {
	for (const rule of RULES)
		for (const sheet of sheets)
			if (findHeaderRow(sheet.rows, rule.header))
				return { broker: rule.broker, kind: rule.kind, sheet: sheet.name };
	return null;
}
