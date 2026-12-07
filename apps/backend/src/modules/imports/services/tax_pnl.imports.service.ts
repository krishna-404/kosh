import { db } from "@backend/db/db";
import type {
	FnoResultRow,
	FnoYearMeta,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import { type Analysis, chunks } from "../lib/analysis.imports";
import { toMoney } from "../lib/decimal.imports";

// A tax report's F&O year — from any broker whose report a parser reads —
// analysed: one line per contract and per kind of charge, for the period the
// report covers. A report for a period already in, line for line, adds
// nothing; a longer one for the same year (all four quarters after the
// first three) is added and read in place of the shorter one.

export async function analyzeTaxPnl(
	accountId: string,
	parsed: ParseResult<FnoResultRow, FnoYearMeta>,
): Promise<Analysis> {
	const errors = parsed.errors.map((e) => ({ row: e.row, message: e.message }));
	const { from, to } = parsed.meta;
	const already =
		from && to
			? await db.rawFnoResults
					.where({ accountId, isLive: true, periodFrom: from, periodTo: to })
					.count()
			: 0;
	const duplicate = already > 0 && already === parsed.rows.length;

	return {
		summary: {
			total: parsed.rows.length + parsed.errors.length,
			new: duplicate ? 0 : parsed.rows.length,
			duplicate: duplicate ? parsed.rows.length : 0,
			error: errors.length,
			questions: 0,
		},
		span: from && to ? { from, to } : null,
		errors,
		rows: parsed.rows.map((r) => ({
			ref: String(r.row),
			date: to ?? "",
			text:
				r.section === "charge"
					? `Charges: ${r.symbol.replace(/_/g, " ")}`
					: `${r.section === "option" ? "Option" : "Future"} ${r.symbol}`,
			// Signed as it touched the money: a loss or a charge is money out.
			amount: toMoney(
				r.section === "charge" ? String(-Number(r.amount)) : r.amount,
			),
			status: duplicate ? ("duplicate" as const) : ("new" as const),
		})),
		problem: null,
		meta: { periodFrom: from, periodTo: to },
		write: async (batchId) => {
			if (duplicate || !from || !to) return;
			for (const group of chunks(parsed.rows))
				await db.rawFnoResults.createMany(
					group.map((r) => ({
						batchId,
						accountId,
						periodFrom: from,
						periodTo: to,
						section: r.section,
						symbol: r.symbol,
						underlying: r.underlying,
						quantity: r.quantity,
						buyValue: r.buyValue,
						sellValue: r.sellValue,
						amount: r.amount,
					})),
				);
		},
	};
}
