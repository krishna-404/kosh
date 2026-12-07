import type { Table } from "./table.js";
import { isValidDate } from "./types.js";

/**
 * The dates a statement says it was downloaded for, read from the title a
 * broker writes above its table: "Ledger for Equity from 2020-04-01 to
 * 2021-03-31", "Tradewise Exits from 2025-04-01 to 2026-03-31", "Equity
 * Holdings Statement as on 2026-12-07" (one day: from and to alike).
 *
 * It matters because a period with nothing in it has no lines: only the
 * title proves it was covered. A CSV download has no title, so none is read.
 *
 * Only the preamble is read — rows with at most two filled cells, before the
 * first row that looks like the table — so a line's own words ("interest
 * from … to …") are never taken for the file's period.
 */

export interface StatedPeriod {
	from: string;
	to: string;
}

const RANGE = /\bfrom\s+(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})\b/i;
const AS_ON = /\bas\s+on\s+(\d{4}-\d{2}-\d{2})\b/i;

/** A preamble row holds a title or a "Client ID | ZZ0000" pair, never a table's columns. */
const PREAMBLE_CELLS = 2;
const SEARCH_ROWS = 40;

const filled = (row: readonly string[]): string[] =>
	row.map((cell) => (cell ?? "").trim()).filter((cell) => cell !== "");

/** The period one cell states, or null. */
export function periodInText(text: string): StatedPeriod | null {
	const range = RANGE.exec(text);
	if (range) {
		const from = range[1] as string;
		const to = range[2] as string;
		return isValidDate(from) && isValidDate(to) && from <= to ? { from, to } : null;
	}
	const asOn = AS_ON.exec(text);
	if (asOn) {
		const day = asOn[1] as string;
		return isValidDate(day) ? { from: day, to: day } : null;
	}
	return null;
}

/** The period a sheet's preamble states, or null when it states none. */
export function statedPeriod(rows: Table): StatedPeriod | null {
	for (const row of rows.slice(0, SEARCH_ROWS)) {
		const cells = filled(row);
		if (cells.length > PREAMBLE_CELLS) return null;
		for (const cell of cells) {
			const period = periodInText(cell);
			if (period) return period;
		}
	}
	return null;
}
