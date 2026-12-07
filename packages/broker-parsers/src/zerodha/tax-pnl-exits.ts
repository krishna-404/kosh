import type { EquityExitRow } from "../rows.js";
import { statedPeriod } from "../stated-period.js";
import { isBlankRow, normaliseCell, type Sheet } from "../table.js";
import { isDecimalString, isValidDate, isValidIsin, type ParseResult, type RowError } from "../types.js";

/**
 * Zerodha Console's Tax P&L workbook, its "Tradewise Exits" sheet → every
 * sale of shares that year, each with the buy it closed. Kosh counts the
 * sales for days no tradebook covers (ADR-036); the tradebook replaces them
 * once it is in.
 *
 * Only the equity sections are read — intraday, short term, long term. A
 * buyback is recorded by the person (the registrar paid the bank), and F&O,
 * funds, currency and commodity are not shares. The sheet names the holder
 * and their PAN: none of that is read.
 *
 * Layout (synthetic, after Console's), one column per cell, sections marked
 * by a row with a single phrase in it:
 *
 *   Tradewise Exits from 2025-04-01 to 2026-03-31
 *   Equity - Intraday
 *   Symbol | ISIN | Entry Date | Exit Date | Quantity | Buy Value | Sell Value | Profit | …
 *   ALPHAX | INE…  | 2025-06-10 | 2025-06-10 | 10 | 1000 | 1020 | 20
 *   Equity - Short Term
 *   Symbol | ISIN | Entry Date | Exit Date | …
 */

interface ExitsMeta {
	/** The period the sheet states, YYYY-MM-DD. */
	from: string | null;
	to: string | null;
	/** The sheet is in the workbook at all (older exports may lack it). */
	found: boolean;
}

const COLUMNS = ["symbol", "isin", "entry date", "exit date", "quantity", "buy value", "sell value"] as const;

/** "Equity - Short Term" → the section; any other one-phrase row starts a section that is not read. */
function sectionOf(title: string): EquityExitRow["section"] | "skip" {
	const key = normaliseCell(title).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
	if (!key.startsWith("equity")) return "skip";
	if (key.endsWith("intraday")) return "intraday";
	if (key.endsWith("short term")) return "short_term";
	if (key.endsWith("long term")) return "long_term";
	return "skip";
}

/** A date as the sheet writes it: 2025-06-10, or 10-06-2025 / 10/06/2025. */
function dateOf(text: string): string | null {
	if (isValidDate(text)) return text;
	const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(text);
	if (!dmy) return null;
	const iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
	return isValidDate(iso) ? iso : null;
}

/** The exits sheet: named "Tradewise Exits…", or failing that the one whose title says so. */
function exitsSheet(sheets: readonly Sheet[]): Sheet | null {
	return (
		sheets.find((s) => normaliseCell(s.name).startsWith("tradewise exits")) ??
		sheets.find((s) => s.rows.slice(0, 10).some((row) => row.some((c) => /tradewise exits/i.test(c ?? "")))) ??
		null
	);
}

export function parseZerodhaTaxPnlExits(sheets: readonly Sheet[]): ParseResult<EquityExitRow, ExitsMeta> {
	const sheet = exitsSheet(sheets);
	if (!sheet) return { rows: [], errors: [], meta: { from: null, to: null, found: false } };

	const period = statedPeriod(sheet.rows);
	const rows: EquityExitRow[] = [];
	const errors: RowError[] = [];
	let section: EquityExitRow["section"] | "skip" | null = null;
	let columns: Map<string, number> | null = null;

	sheet.rows.forEach((raw, index) => {
		const row = index + 1;
		if (isBlankRow(raw)) return;
		const cells = raw.map((c) => (c ?? "").trim());
		const filled = cells.filter((c) => c !== "");
		if (filled.length === 1) {
			section = sectionOf(filled[0] as string);
			columns = null;
			return;
		}
		if (section === null || section === "skip") return;

		const keys = cells.map((c) => normaliseCell(c));
		if (keys.includes("symbol") && keys.includes("exit date")) {
			const found = new Map<string, number>();
			keys.forEach((key, i) => {
				if (key && !found.has(key)) found.set(key, i);
			});
			columns = COLUMNS.every((name) => found.has(name)) ? found : null;
			if (!columns)
				errors.push({ row, code: "bad_header", message: "This Tax P&L’s list of sales is missing a column." });
			return;
		}
		if (!columns) return;
		const at = columns;
		const cell = (name: (typeof COLUMNS)[number]): string => cells[at.get(name) as number] ?? "";

		const symbol = cell("symbol");
		const exitText = cell("exit date");
		// A total or a note under the list: no share, or no day it was sold.
		if (symbol === "" || exitText === "") return;
		const fail = (code: RowError["code"], message: string) => errors.push({ row, code, message });

		const entryDate = dateOf(cell("entry date"));
		const exitDate = dateOf(exitText);
		if (!entryDate || !exitDate) {
			fail("bad_date", `Invalid date for ${symbol}`);
			return;
		}
		const isin = cell("isin").toUpperCase();
		if (isin !== "" && !isValidIsin(isin)) {
			fail("bad_isin", `Invalid ISIN for ${symbol}: ${isin}`);
			return;
		}
		const quantity = cell("quantity");
		const buyValue = cell("buy value");
		const sellValue = cell("sell value");
		for (const [name, value] of [
			["quantity", quantity],
			["buy value", buyValue],
			["sell value", sellValue],
		] as const)
			if (!isDecimalString(value)) {
				fail("bad_number", `Invalid ${name} for ${symbol}: ${value}`);
				return;
			}
		if (Number(quantity) <= 0) {
			fail("bad_number", `Invalid quantity for ${symbol}: ${quantity}`);
			return;
		}
		rows.push({
			row,
			section,
			symbol,
			isin: isin === "" ? null : isin,
			entryDate,
			exitDate,
			quantity,
			buyValue,
			sellValue,
		});
	});

	return { rows, errors, meta: { from: period?.from ?? null, to: period?.to ?? null, found: true } };
}
