import { db } from "@backend/db/db";
import type {
	FnoResultRow,
	FnoYearMeta,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import { type Analysis, chunks } from "../lib/analysis.imports";
import { toMoney } from "../lib/decimal.imports";

// A tax report's year — from any broker whose report a parser reads —
// analysed. Its F&O part: one line per contract and per kind of charge, for
// the period the report covers. A report for a period already in, line for
// line, adds nothing; a longer one for the same year (all four quarters
// after the first three) is added and read in place of the shorter one. Its
// sales of shares, when it lists them, are analysed apart
// (`tax_pnl_sales.imports.service.ts`) and go in with it.

export async function analyzeTaxPnl(
	accountId: string,
	parsed: ParseResult<FnoResultRow, FnoYearMeta>,
	sales: Analysis | null = null,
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
	const fnoNew = duplicate ? 0 : parsed.rows.length;

	return {
		summary: {
			total:
				parsed.rows.length + parsed.errors.length + (sales?.summary.total ?? 0),
			new: fnoNew + (sales?.summary.new ?? 0),
			duplicate:
				(duplicate ? parsed.rows.length : 0) + (sales?.summary.duplicate ?? 0),
			error: errors.length + (sales?.summary.error ?? 0),
			questions: sales?.summary.questions ?? 0,
			...(sales?.summary.sameElsewhere
				? { sameElsewhere: sales.summary.sameElsewhere }
				: {}),
		},
		span: from && to ? { from, to } : (sales?.span ?? null),
		errors: [...errors, ...(sales?.errors ?? [])],
		rows: [
			...parsed.rows.map((r) => ({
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
			...(sales?.rows ?? []),
		],
		problem: null,
		meta: {
			periodFrom: from,
			periodTo: to,
			...(sales ? { sales: sales.meta } : {}),
		},
		write: async (batchId) => {
			if (sales) await sales.write(batchId);
			if (duplicate || !from || !to || fnoNew === 0) return;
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
