import { db } from "@backend/db/db";
import { resolveInstruments } from "@backend/modules/instruments/services/resolve.instruments.service";
import type {
	TradebookMeta,
	TradeRow,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import {
	type Analysis,
	chunks,
	type PreviewRow,
	toEpoch,
} from "../lib/analysis.imports";
import { mulToMoney, trimDecimal } from "../lib/decimal.imports";
import { freshCredits, writeCredits } from "./credits.imports.service";

// A tradebook — from any source — analysed: which fills are new, which are
// already in, which need an ISIN; and writing the new ones as raw rows, a
// recognition event each and the trades.

export async function analyzeTradebook(
	accountId: string,
	// `charges`: what the broker reports on the fill (Dhan's API). Kept on the
	// raw row; the cash leg, charges included, comes in through the ledger.
	parsed: ParseResult<TradeRow & { charges?: string }, TradebookMeta>,
	broker: string,
): Promise<Analysis> {
	const errors = parsed.errors.map((e) => ({ row: e.row, message: e.message }));

	const ids = parsed.rows.map((r) => r.brokerTradeId);
	const existing =
		ids.length > 0
			? await db.rawTrades
					.where({ accountId, isLive: true, brokerTradeId: { in: ids } })
					.pluck("brokerTradeId")
			: [];
	const seen = new Set(existing.filter((v): v is string => v !== null));
	// The same fill twice in one file is one fill.
	const fresh = parsed.rows.filter((t) => {
		if (seen.has(t.brokerTradeId)) return false;
		seen.add(t.brokerTradeId);
		return true;
	});
	const freshIds = new Set(fresh.map((t) => t.brokerTradeId));
	const credits = await freshCredits(accountId, parsed.meta.credits ?? []);
	const needsIsin = fresh.filter((t) => t.isin === null).length;

	const rows: PreviewRow[] = parsed.rows.map((t) => ({
		ref: t.brokerTradeId,
		date: t.tradeDate,
		text: `${t.side === "buy" ? "Bought" : "Sold"} ${trimDecimal(t.quantity)} ${t.symbol} at ₹${trimDecimal(t.price)}`,
		amount: mulToMoney(t.quantity, t.price),
		status: !freshIds.has(t.brokerTradeId)
			? "duplicate"
			: t.isin === null
				? "question"
				: "new",
	}));
	// A duplicate inside the file shows once as new, later copies as duplicate.
	const shown = new Set<string>();
	for (const row of rows) {
		if (row.status !== "duplicate" && shown.has(row.ref))
			row.status = "duplicate";
		shown.add(row.ref);
	}

	return {
		summary: {
			total: parsed.rows.length + errors.length,
			new: fresh.length,
			duplicate: parsed.rows.length - fresh.length,
			error: errors.length,
			questions: needsIsin,
		},
		span: parsed.meta.tradeDateSpan,
		errors,
		rows,
		problem: null,
		meta: {
			segments: parsed.meta.segments,
			...("skipped" in parsed.meta ? { skipped: parsed.meta.skipped } : {}),
			...(credits.length > 0 ? { shareCredits: credits.length } : {}),
		},
		evidence: credits.length,
		write: async (batchId) => {
			await writeCredits(batchId, accountId, credits);
			const instruments = await resolveInstruments(fresh, broker);
			for (const group of chunks(fresh)) {
				const raws = await db.rawTrades
					.createMany(
						group.map((t) => ({
							batchId,
							accountId,
							tradeDate: t.tradeDate,
							execTime: t.executedAt ? Date.parse(`${t.executedAt}Z`) : null,
							brokerSymbol: t.symbol,
							exchange: t.exchange,
							isin: t.isin,
							side: t.side,
							quantity: t.quantity,
							price: t.price,
							brokerTradeId: t.brokerTradeId,
							brokerOrderId: t.brokerOrderId,
							charges: t.charges === undefined ? null : { total: t.charges },
							rawRow: { ...t },
						})),
					)
					.select("id");
				// A fill with no ISIN stays raw until someone says what it is.
				const known = group
					.map((t, i) => ({ t, rawId: raws[i]?.id as string }))
					.filter(({ t }) => t.isin !== null);
				if (known.length === 0) continue;
				const events = await db.events
					.createMany(
						known.map(({ t, rawId }) => ({
							accountId,
							kind: "trade_recognized" as const,
							payload: { batchId, rawTradeId: rawId },
							actor: "system" as const,
							occurredAt: toEpoch(t.tradeDate),
						})),
					)
					.select("id");
				await db.trades.createMany(
					known.map(({ t, rawId }, i) => {
						const gross = mulToMoney(t.quantity, t.price);
						return {
							rawTradeId: rawId,
							accountId,
							instrumentId: instruments.get(t.isin as string) as string,
							tradeDate: t.tradeDate,
							side: t.side,
							quantity: t.quantity,
							price: t.price,
							grossValue: gross,
							// Zerodha's tradebook carries no charges; they reach the
							// account through the ledger's settlement lines.
							totalCharges: "0.00",
							netValue: gross,
							recognizedEventId: events[i]?.id as string,
						};
					}),
				);
			}
		},
	};
}
