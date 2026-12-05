import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import type {
	LedgerLine,
	LedgerMeta,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";

// Brokers answer for a limited span at a time. These split a span into
// windows and join the ledgers read for each back into one statement.

export interface Span {
	from: string;
	to: string;
}

/** [from, to] in windows of `days`, oldest first. */
export function windows(from: string, to: string, days: number): Span[] {
	const out: Span[] = [];
	for (let start = from; start <= to; start = addDays(start, days)) {
		const end = addDays(start, days - 1);
		out.push({ from: start, to: end < to ? end : to });
	}
	return out;
}

/** Several windows of one ledger, each already oldest first, as one statement. */
export function joinLedgers(
	parts: ParseResult<LedgerLine, LedgerMeta>[],
): ParseResult<LedgerLine, LedgerMeta> {
	const rows: LedgerLine[] = [];
	const errors: ParseResult<LedgerLine, LedgerMeta>["errors"] = [];
	const nonEmpty = parts.filter((p) => p.rows.length > 0);
	for (const p of parts) {
		for (const e of p.errors) errors.push({ ...e, row: rows.length + e.row });
		for (const r of p.rows) rows.push({ ...r, row: rows.length + 1 });
	}
	const dates = rows.map((r) => r.postingDate).sort();
	return {
		rows,
		errors,
		meta: {
			openingBalance: nonEmpty[0]?.meta.openingBalance ?? null,
			closingBalance:
				nonEmpty[nonEmpty.length - 1]?.meta.closingBalance ?? null,
			postingDateSpan:
				dates.length > 0
					? { from: dates[0] as string, to: dates[dates.length - 1] as string }
					: null,
			voucherTypes: [...new Set(rows.map((r) => r.voucherType))],
		},
	};
}
