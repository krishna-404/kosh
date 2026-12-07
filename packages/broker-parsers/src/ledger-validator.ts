import { dec6, dec6ToString } from "./decimal6.js";
import type { LedgerLine, LedgerMeta } from "./rows.js";
import type { RowError } from "./types.js";

/**
 * The ledger balance-reproduction gate: replay every line from the opening
 * balance (balance − debit + credit) and demand the file's own running
 * `net_balance` at every step, exactly, at the file's native 6dp — no float
 * tolerance. A single mismatch fails the whole file (validate-before-acting:
 * atomically applied or not at all), because it means rows are missing,
 * reordered, or corrupted — and any of those silently poisons fund-flow
 * returns downstream.
 *
 * Exactly means to the file's own precision. Console's CSV carries six
 * places; its spreadsheet rounds every amount to four, so a line there can
 * land up to 0.0002 off the true running total. Each line is allowed that
 * much (two units of the last place the file uses) and the replay then
 * carries on from the balance the file states, so rounding never adds up —
 * while a missing line, which moves the balance by its whole amount, still
 * fails the file.
 */
export interface LedgerValidationResult {
	ok: boolean;
	errors: RowError[];
	/** Non-fatal observations (e.g. non-monotonic posting dates). */
	warnings: RowError[];
}

export function validateLedgerBalances(
	rows: LedgerLine[],
	meta: LedgerMeta,
): LedgerValidationResult {
	const errors: RowError[] = [];
	const warnings: RowError[] = [];

	if (meta.openingBalance === null) {
		errors.push({ row: 0, code: "balance_mismatch", message: "Missing Opening Balance row" });
		return { ok: false, errors, warnings };
	}

	let running = dec6(meta.openingBalance);
	const tolerance = roundingAllowance(rows, meta);
	let prevDate = "";
	for (const line of rows) {
		running = running - dec6(line.debit) + dec6(line.credit);
		const stated = dec6(line.netBalance);
		const off = running > stated ? running - stated : stated - running;
		if (off > tolerance) {
			errors.push({
				row: line.row,
				code: "balance_mismatch",
				message:
					`Running balance ${dec6ToString(running)} != stated ${line.netBalance} ` +
					`at "${line.particulars.slice(0, 60)}" — file has missing, reordered, or corrupt rows`,
			});
			// One mismatch corrupts every subsequent comparison; stop here.
			return { ok: false, errors, warnings };
		}
		running = stated;
		if (prevDate && line.postingDate < prevDate) {
			warnings.push({
				row: line.row,
				code: "bad_date",
				message: `posting_date ${line.postingDate} earlier than previous row (${prevDate})`,
			});
		}
		prevDate = line.postingDate;
	}

	const closing = meta.closingBalance === null ? null : dec6(meta.closingBalance);
	if (closing !== null && (running > closing ? running - closing : closing - running) > tolerance) {
		errors.push({
			row: 0,
			code: "balance_mismatch",
			message: `Final balance ${dec6ToString(running)} != Closing Balance ${meta.closingBalance}`,
		});
	}

	return { ok: errors.length === 0, errors, warnings };
}

/** Places after the point, at most six. */
const places = (value: string): number => Math.min(6, value.split(".")[1]?.length ?? 0);

/**
 * How far, in millionths, a line may land from the stated balance: two units
 * of the last place the file writes (0 for a six-place file). The finest
 * place seen anywhere is the file's precision; an amount like "29.5" only
 * dropped its trailing zeros.
 */
function roundingAllowance(rows: readonly LedgerLine[], meta: LedgerMeta): bigint {
	let finest = meta.openingBalance === null ? 0 : places(meta.openingBalance);
	for (const line of rows)
		finest = Math.max(finest, places(line.debit), places(line.credit), places(line.netBalance));
	return finest >= 6 ? 0n : 2n * 10n ** BigInt(6 - finest);
}
