import type { ChargeType } from "@connected-repo/zod-schemas/enums.zod";
import type { FnoResultRow, FnoYearMeta } from "../rows.js";
import { isBlankRow, normaliseCell, type Sheet } from "../table.js";
import { isDecimalString, isValidDate, type ParseResult, type RowError } from "../types.js";

/**
 * Zerodha Console's Tax P&L workbook (Reports → Tax P&L, one financial year)
 * → what F&O did that year: the profit or loss on each contract, options and
 * futures apart, and the year's charges by kind.
 *
 * Only the "F&O" sheet is read here. The ledger already holds every F&O
 * day's money ("Net obligation for Equity F&O"); this sheet says what made
 * it up. The sales of shares ("Tradewise Exits") are read apart, by
 * `tax-pnl-exits.ts` (ADR-037); dividends come from the exchange's
 * announcements (ADR-026), so the workbook's other sheets are left alone. The workbook names the holder and their PAN: none of that is
 * read here.
 *
 * Observed layout (FY 2020-21 to FY 2026-27 exports), one column per cell,
 * sections marked by a row with a single word in it:
 *
 *   Taxpnl Statement for F&O from 2024-04-01 to 2025-03-31
 *   Charges
 *   Account Head | Amount            ← "Brokerage - Z | 4000.0", …
 *   Other Charges
 *   Other Credits & Debits | 0.0
 *   Options
 *   Symbol | Quantity | Buy Value | Sell Value | Realized P&L
 *   NIFTY2461323400PE | 6900.0 | 361683.75 | 258036.2488 | -103647.5
 *   Futures
 *   Symbol | Quantity | Buy Value | Sell Value | Realized P&L
 */

const PERIOD = /from\s+(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/i;

/** Console's account heads ("Brokerage - Z") → Kosh's kinds of charge. */
const HEADS: readonly [RegExp, ChargeType][] = [
	[/^brokerage/, "brokerage"],
	[/^securities transaction tax/, "stt"],
	[/^exchange transaction/, "exchange_txn"],
	[/^clearing/, "clearing"],
	[/^(central|state|integrated) gst/, "gst"],
	[/^sebi/, "sebi_fee"],
	[/^stamp duty/, "stamp_duty"],
	[/^ipft/, "ipft"],
];

const chargeKind = (head: string): ChargeType =>
	HEADS.find(([pattern]) => pattern.test(head))?.[1] ?? "other";

const MONTH = "JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC";
// NIFTY24JUN23400CE (monthly), NIFTY2461323400PE (weekly: year, month 1-9/O/N/D, day),
// BANKNIFTY22D0836300PE, RELIANCE24JULFUT.
const CONTRACT = new RegExp(`^(.+?)\\d{2}(?:(?:${MONTH})|[1-9OND]\\d{2})(?:\\d+(?:\\.\\d+)?(?:CE|PE)|FUT)$`);

/** What a contract is on: "NIFTY2461323400PE" → "NIFTY". Null when the name is not one Kosh can read. */
export function fnoUnderlying(symbol: string): string | null {
	return CONTRACT.exec(symbol.trim().toUpperCase())?.[1] ?? null;
}

const SECTIONS: Record<string, FnoResultRow["section"] | "charges" | "other_charges" | "skip"> = {
	options: "option",
	futures: "future",
	charges: "charges",
	"other charges": "other_charges",
	"realized profit breakdown": "skip",
	"turnover breakdown": "skip",
};

/** The F&O sheet: a sheet named "F&O", or failing that the first one whose title says F&O. */
function fnoSheet(sheets: readonly Sheet[]): Sheet | null {
	return (
		sheets.find((s) => normaliseCell(s.name) === "f&o") ??
		sheets.find((s) => s.rows.slice(0, 10).some((row) => row.some((c) => /statement for f&o/i.test(c ?? "")))) ??
		null
	);
}

export function parseZerodhaTaxPnl(sheets: readonly Sheet[]): ParseResult<FnoResultRow, FnoYearMeta> {
	const errors: RowError[] = [];
	const emptyMeta: FnoYearMeta = { from: null, to: null };
	const sheet = fnoSheet(sheets);
	if (!sheet) {
		errors.push({ row: 0, code: "bad_header", message: "This Tax P&L has no F&O sheet." });
		return { rows: [], errors, meta: emptyMeta };
	}

	let from: string | null = null;
	let to: string | null = null;
	const rows: FnoResultRow[] = [];
	let section: (typeof SECTIONS)[string] | null = null;

	sheet.rows.forEach((raw, index) => {
		const row = index + 1;
		if (isBlankRow(raw)) return;
		const cells = raw.map((c) => (c ?? "").trim()).filter((c) => c !== "");
		const first = cells[0] ?? "";
		const key = normaliseCell(first);

		if (from === null) {
			const period = PERIOD.exec(first);
			if (period && isValidDate(period[1] as string) && isValidDate(period[2] as string)) {
				from = period[1] as string;
				to = period[2] as string;
				return;
			}
		}
		if (cells.length === 1 && key in SECTIONS) {
			section = SECTIONS[key] ?? null;
			return;
		}
		// Column headings and the client block carry no amounts.
		if (key === "symbol" || key === "account head" || key === "client id" || key === "client name" || key === "pan")
			return;
		const fail = (code: RowError["code"], message: string) => errors.push({ row, code, message });

		if (section === "charges" || section === "other_charges") {
			if (cells.length < 2) return;
			const amount = cells[1] as string;
			if (!isDecimalString(amount)) {
				fail("bad_number", `Invalid amount for ${first}: ${amount}`);
				return;
			}
			if (Number(amount) === 0) return;
			const head = normaliseCell(first.replace(/\s*-\s*z$/i, ""));
			rows.push({
				row,
				section: "charge",
				// "Other Credits & Debits" is signed as the account saw it: − is money out.
				symbol: section === "other_charges" ? "other" : chargeKind(head),
				underlying: null,
				quantity: null,
				buyValue: null,
				sellValue: null,
				amount: section === "other_charges" ? String(-Number(amount)) : amount,
			});
			return;
		}
		if (section === "option" || section === "future") {
			if (cells.length < 5) {
				fail("missing_field", `Incomplete line for ${first}`);
				return;
			}
			const [symbol, quantity, buyValue, sellValue, realised] = cells as [string, string, string, string, string];
			for (const [name, value] of [
				["quantity", quantity],
				["buy value", buyValue],
				["sell value", sellValue],
				["realized P&L", realised],
			] as const)
				if (!isDecimalString(value)) {
					fail("bad_number", `Invalid ${name} for ${symbol}: ${value}`);
					return;
				}
			rows.push({
				row,
				section,
				symbol,
				underlying: fnoUnderlying(symbol),
				quantity,
				buyValue,
				sellValue,
				amount: realised,
			});
		}
	});

	if (from === null)
		errors.push({
			row: 0,
			code: "bad_date",
			message: "This Tax P&L doesn’t say which year it is for.",
		});
	return { rows, errors, meta: { from, to } };
}
