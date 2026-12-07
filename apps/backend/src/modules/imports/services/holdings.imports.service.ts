import { db } from "@backend/db/db";
import type {
	HoldingRow,
	HoldingsMeta,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import { type Analysis, chunks } from "../lib/analysis.imports";
import { trimDecimal } from "../lib/decimal.imports";
import { recordSectors } from "./sectors.imports.service";

// What the broker says is held on a day, from any source. Never the source
// of positions — the cross-check against what the trades work out to.

export async function analyzeHoldingRows(
	accountId: string,
	parsed: ParseResult<HoldingRow, HoldingsMeta>,
	asOfInput: string | undefined,
): Promise<Analysis> {
	const errors = parsed.errors.map((e) => ({ row: e.row, message: e.message }));
	const asOf = parsed.meta.asOf ?? asOfInput ?? null;

	return {
		summary: {
			total: parsed.rows.length + errors.length,
			new: parsed.rows.length,
			duplicate: 0,
			error: errors.length,
			questions: 0,
		},
		span: asOf ? { from: asOf, to: asOf } : null,
		errors,
		rows: parsed.rows.map((h) => ({
			ref: String(h.row),
			date: asOf,
			text: `${trimDecimal(h.quantity)} ${h.symbol}`,
			amount: null,
			status: "new" as const,
		})),
		problem: asOf
			? null
			: {
					code: "needs_date",
					message:
						"This holdings statement doesn’t say which day it is for. Tell Kosh the date it was downloaded for.",
				},
		meta: { asOf },
		write: async (batchId) => {
			if (!asOf) return;
			// A newer statement for the same day replaces the older one.
			await db.rawHoldingsSnapshots
				.where({ accountId, asOf, isLive: true })
				.update({ isLive: false });
			for (const group of chunks(parsed.rows))
				await db.rawHoldingsSnapshots.createMany(
					group.map((h) => ({
						batchId,
						accountId,
						asOf,
						isin: h.isin,
						brokerSymbol: h.symbol,
						quantity: h.quantity,
						avgPrice: h.averagePrice,
						rawRow: { ...h },
					})),
				);
			// The sector each share is filed under, where the statement says.
			await recordSectors(parsed.rows);
		},
	};
}
