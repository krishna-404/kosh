import { db } from "@backend/db/db";
import type {
	EquityExitRow,
	TradeRow,
} from "@connected-repo/broker-parsers/rows";
import type { Analysis, PreviewRow } from "../lib/analysis.imports";
import { toMoney, trimDecimal } from "../lib/decimal.imports";
import { coversDay, type Stretch } from "../lib/stretches.imports";
import { loadCoverage, taxPnlBatchIds } from "./coverage.imports.service";
import { analyzeTradebook } from "./tradebook.imports.service";

// The sales a tax report lists (ADR-036), counted for the days no tradebook
// covers: summed per share and day into one sale, at the money it fetched.
// A buy is counted with it only when the report's own year holds it (bought
// and sold within the year, so no earlier tradebook has it) and it cost
// something (free shares come from a bonus or split, which Kosh counts
// itself). Written as trades like a tradebook's, under ids of their own
// (`tax_pnl:sell:<isin>:<day>`), so the same report twice adds nothing; a
// tradebook covering the day later takes their place (`replaceTaxPnlSales`).

/** A Tax P&L's trades carry ids of their own. */
const TRADE_ID = "tax_pnl:";

interface Lot {
	side: "buy" | "sell";
	isin: string;
	symbol: string;
	date: string;
	quantity: number;
	value: number;
}

/** One trade per share, side and day: what the report's exits add up to. */
function lotsOfExits(
	exits: readonly EquityExitRow[],
	period: Stretch | null,
): Lot[] {
	const lots = new Map<string, Lot>();
	const add = (
		lot: Omit<Lot, "quantity" | "value">,
		quantity: number,
		value: number,
	) => {
		const key = `${lot.side}:${lot.isin}:${lot.date}`;
		const was = lots.get(key);
		if (was) {
			was.quantity += quantity;
			was.value += value;
		} else lots.set(key, { ...lot, quantity, value });
	};
	for (const e of exits) {
		if (!e.isin) continue;
		const quantity = Number(e.quantity);
		add(
			{ side: "sell", isin: e.isin, symbol: e.symbol, date: e.exitDate },
			quantity,
			Number(e.sellValue),
		);
		if (
			period &&
			e.entryDate >= period.from &&
			e.entryDate <= period.to &&
			Number(e.buyValue) > 0
		)
			add(
				{ side: "buy", isin: e.isin, symbol: e.symbol, date: e.entryDate },
				quantity,
				Number(e.buyValue),
			);
	}
	return [...lots.values()].sort(
		(a, b) => a.date.localeCompare(b.date) || a.side.localeCompare(b.side),
	);
}

const asTrade = (lot: Lot): TradeRow => ({
	symbol: lot.symbol,
	isin: lot.isin,
	tradeDate: lot.date,
	// The report does not say which exchange.
	exchange: "other",
	segment: "EQ",
	series: "EQ",
	side: lot.side,
	auction: false,
	quantity: trimDecimal(lot.quantity.toFixed(6)),
	price: (lot.value / lot.quantity).toFixed(4),
	brokerTradeId: `${TRADE_ID}${lot.side}:${lot.isin}:${lot.date}`,
	brokerOrderId: `${TRADE_ID}${lot.date}`,
	executedAt: null,
});

export async function analyzeTaxPnlSales(
	accountId: string,
	exits: readonly EquityExitRow[],
	period: Stretch | null,
	broker: string,
): Promise<Analysis> {
	const { tradebook } = await loadCoverage(accountId);
	const lots = lotsOfExits(exits, period);
	// A day a tradebook covers has its trades from there.
	const covered = lots.filter((l) => coversDay(tradebook, l.date));
	const wanted = lots.filter((l) => !coversDay(tradebook, l.date)).map(asTrade);
	const days = wanted.map((t) => t.tradeDate).sort();
	const first = days[0];
	const last = days[days.length - 1];
	const analysis = await analyzeTradebook(
		accountId,
		{
			rows: wanted,
			errors: [],
			meta: {
				tradeDateSpan: first && last ? { from: first, to: last } : null,
				segments: ["EQ"],
			},
		},
		broker,
	);
	const fromTradebook: PreviewRow[] = covered.map((l) => ({
		ref: `${l.side}:${l.isin}:${l.date}`,
		date: l.date,
		text: `${l.side === "buy" ? "Bought" : "Sold"} ${trimDecimal(l.quantity.toFixed(6))} ${l.symbol}`,
		amount: toMoney(l.value.toFixed(4)),
		status: "duplicate",
	}));
	return {
		...analysis,
		summary: {
			...analysis.summary,
			total: analysis.summary.total + covered.length,
			duplicate: analysis.summary.duplicate + covered.length,
		},
		rows: [...analysis.rows, ...fromTradebook],
		meta: { trades: wanted.length, fromTradebook: covered.length },
	};
}

/**
 * A Tax P&L's trades count only on days no tradebook covers. Run whenever
 * what the tradebooks cover may have changed (a tradebook or a Tax P&L added
 * or undone): a covered day's trades step aside for the tradebook's, and come
 * back if that tradebook is undone. Rows are never deleted. Returns how many
 * trades changed.
 */
export async function replaceTaxPnlSales(accountId: string): Promise<number> {
	const taxIds = await taxPnlBatchIds(accountId);
	if (taxIds.length === 0) return 0;
	const { tradebook } = await loadCoverage(accountId);
	const trades = await db.trades
		.unscope("default")
		.where({
			accountId,
			rawTradeId: {
				in: db.rawTrades
					.unscope("default")
					.where({ batchId: { in: taxIds }, isLive: true })
					.select("id"),
			},
		})
		.select("id", "tradeDate", "isLive");
	const off = trades
		.filter((t) => t.isLive && coversDay(tradebook, t.tradeDate))
		.map((t) => t.id);
	const on = trades
		.filter((t) => !t.isLive && !coversDay(tradebook, t.tradeDate))
		.map((t) => t.id);
	const all = db.trades.unscope("default");
	if (off.length > 0)
		await all.where({ id: { in: off } }).update({ isLive: false });
	if (on.length > 0)
		await all.where({ id: { in: on } }).update({ isLive: true });
	return off.length + on.length;
}
