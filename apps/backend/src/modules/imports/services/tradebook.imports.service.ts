import { db } from "@backend/db/db";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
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

// A tradebook — from any source — analysed: which fills are new, which are
// already in, which need an ISIN; and writing the new ones as raw rows, a
// recognition event each and the trades.

/** Brokers whose own symbol for a share is worth remembering. */
const ALIAS_BROKERS = new Set(["zerodha", "dhan"] as const);
type AliasBroker = typeof ALIAS_BROKERS extends Set<infer B> ? B : never;
const isAliasBroker = (broker: string): broker is AliasBroker =>
	ALIAS_BROKERS.has(broker as AliasBroker);

/** Get-or-create the instrument for each ISIN, with a broker-symbol alias. */
async function resolveInstruments(
	trades: { isin: string | null; symbol: string; exchange: string }[],
	broker: string,
): Promise<Map<string, string>> {
	const byIsin = new Map<string, { symbol: string; exchange: string }>();
	for (const t of trades)
		if (t.isin && !byIsin.has(t.isin)) byIsin.set(t.isin, t);
	const isins = [...byIsin.keys()];
	if (isins.length === 0) return new Map();

	// A share keeps its place across a change of ISIN (a face-value split).
	const idByIsin = await findInstrumentsByIsin(isins);
	const missing = isins.filter((isin) => !idByIsin.has(isin));
	for (const group of chunks(missing)) {
		const created = await db.instruments
			.createMany(
				group.map((isin) => {
					const seen = byIsin.get(isin) as { symbol: string; exchange: string };
					return {
						kind: "equity" as const,
						isin,
						symbolCanonical: seen.symbol,
						name: seen.symbol,
						currency: "INR",
						exchangeCalendar:
							seen.exchange === "NSE" || seen.exchange === "BSE"
								? seen.exchange
								: null,
					};
				}),
			)
			.select("id", "isin");
		for (const i of created) idByIsin.set(i.isin as string, i.id);
	}

	// Remember the symbol each broker uses, once.
	const brokerEnum = isAliasBroker(broker) ? broker : null;
	if (brokerEnum) {
		const ids = [...idByIsin.values()];
		const aliases = await db.instrumentAliases
			.where({
				instrumentId: { in: ids },
				aliasKind: "broker_symbol",
				broker: brokerEnum,
			})
			.select("instrumentId", "alias");
		const have = new Set(aliases.map((a) => `${a.instrumentId}:${a.alias}`));
		const wanted = [...byIsin]
			.map(([isin, seen]) => ({
				instrumentId: idByIsin.get(isin) as string,
				alias: seen.symbol,
			}))
			.filter((a) => !have.has(`${a.instrumentId}:${a.alias}`));
		for (const group of chunks(wanted))
			await db.instrumentAliases.createMany(
				group.map((a) => ({
					...a,
					aliasKind: "broker_symbol" as const,
					broker: brokerEnum,
				})),
			);
	}
	return idByIsin;
}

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
		},
		write: async (batchId) => {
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
