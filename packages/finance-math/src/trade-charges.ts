// What buying and selling Indian shares costs beyond the price, and how a
// broker's one bill for a day's trades splits into the kinds of charge. Pure.
//
// The ledger's settlement line is the truth: it is the day's trades plus
// every charge on them. A broker that lists the charges on each fill (Dhan)
// gives the split. For one that does not (Zerodha's tradebook), the taxes and
// fees set by law and by the exchange are worked out from the rates in force
// on the trade's day, and what is left of the bill is the broker's brokerage
// with its GST. When the worked-out parts come to more than the bill, they
// are scaled down to it: the parts follow the bill, never the other way.

export const TRADE_CHARGE_KINDS = [
	"brokerage",
	"stt",
	"stamp_duty",
	"exchange_txn",
	"sebi_fee",
	"gst",
	"other",
] as const;
export type TradeChargeKind = (typeof TRADE_CHARGE_KINDS)[number];
export type ChargeParts = Partial<Record<TradeChargeKind, number>>;

export interface ChargeableTrade {
	/** YYYY-MM-DD, the day it was traded. */
	date: string;
	side: "buy" | "sell";
	/** Price × quantity. */
	value: number;
	exchange: string | null;
	/** The part of the trade bought and sold back the same day (0–1): taxed at the lower intraday rates. */
	intraday: number;
	/** The charges the broker listed on the fill, when it did. */
	reported: ChargeParts | null;
}

interface Rates {
	sttDelivery: number;
	sttIntradaySell: number;
	stampDeliveryBuy: number;
	stampIntradayBuy: number;
	exchange: number;
	sebi: number;
	gst: number;
}

/** A rate and the day it took effect, newest last. */
type Dated = readonly (readonly [from: string, rate: number])[];
const on = (table: Dated, date: string): number => {
	let rate = table[0]?.[1] ?? 0;
	for (const [from, value] of table) if (date >= from) rate = value;
	return rate;
};

// Equity, cash market. Sources: the Finance Acts (STT), the Indian Stamp Act
// as amended from 1 July 2020 (before it, each state's own rate — 0.01% is
// taken), the exchanges' circulars (one flat rate from 1 Oct 2024), SEBI's
// turnover fee (₹10 a crore), GST at 18% on the broker's and the exchange's
// fees since 1 July 2017 (service tax at 15% before).
const STT_DELIVERY: Dated = [
	["2004-10-01", 0.00125],
	["2013-06-01", 0.001],
];
const STT_INTRADAY_SELL: Dated = [["2004-10-01", 0.00025]];
const STAMP_DELIVERY_BUY: Dated = [
	["2004-10-01", 0.0001],
	["2020-07-01", 0.00015],
];
const STAMP_INTRADAY_BUY: Dated = [
	["2004-10-01", 0.00002],
	["2020-07-01", 0.00003],
];
const NSE_EXCHANGE: Dated = [
	["2004-10-01", 0.0000322],
	["2024-10-01", 0.0000297],
];
const BSE_EXCHANGE: Dated = [["2004-10-01", 0.0000375]];
const SEBI_FEE: Dated = [["2004-10-01", 0.000001]];
const GST: Dated = [
	["2004-10-01", 0.15],
	["2017-07-01", 0.18],
];

function ratesOn(date: string, exchange: string | null): Rates {
	return {
		sttDelivery: on(STT_DELIVERY, date),
		sttIntradaySell: on(STT_INTRADAY_SELL, date),
		stampDeliveryBuy: on(STAMP_DELIVERY_BUY, date),
		stampIntradayBuy: on(STAMP_INTRADAY_BUY, date),
		exchange: on(exchange === "BSE" ? BSE_EXCHANGE : NSE_EXCHANGE, date),
		sebi: on(SEBI_FEE, date),
		gst: on(GST, date),
	};
}

/** The taxes and fees the law and the exchange set on one trade — everything but the broker's own brokerage. */
export function statutoryCharges(trade: ChargeableTrade): ChargeParts {
	const r = ratesOn(trade.date, trade.exchange);
	const intraday = Math.min(1, Math.max(0, trade.intraday));
	const delivery = 1 - intraday;
	const buy = trade.side === "buy";
	const exchange = trade.value * r.exchange;
	const sebi = trade.value * r.sebi;
	return {
		stt: trade.value * (delivery * r.sttDelivery + (buy ? 0 : intraday * r.sttIntradaySell)),
		stamp_duty: buy ? trade.value * (delivery * r.stampDeliveryBuy + intraday * r.stampIntradayBuy) : 0,
		exchange_txn: exchange,
		sebi_fee: sebi,
		gst: (exchange + sebi) * r.gst,
	};
}

const sum = (parts: ChargeParts): number =>
	TRADE_CHARGE_KINDS.reduce((total, kind) => total + (parts[kind] ?? 0), 0);

const scaled = (parts: ChargeParts, by: number): ChargeParts =>
	Object.fromEntries(Object.entries(parts).map(([kind, amount]) => [kind, (amount ?? 0) * by]));

const add = (into: ChargeParts, kind: TradeChargeKind, amount: number): void => {
	into[kind] = (into[kind] ?? 0) + amount;
};

const hasReport = (trade: ChargeableTrade): boolean =>
	trade.reported !== null && Object.values(trade.reported).some((v) => v !== undefined);

export interface SplitCost {
	/** The bill by kind; adds up to it. */
	parts: ChargeParts;
	/** Each trade's share of the bill, by kind, in the order given. */
	perTrade: ChargeParts[];
	/** True when any part was worked out from the rates rather than listed by the broker. */
	worked: boolean;
}

/**
 * Split what a settlement took beyond its trades (`total`, positive) into the
 * kinds of charge, and across the trades it settled.
 */
export function splitTradingCost(total: number, trades: readonly ChargeableTrade[]): SplitCost {
	if (trades.length === 0) return { parts: { other: total }, perTrade: [], worked: false };
	const perTrade: ChargeParts[] = trades.map((t) => (hasReport(t) ? { ...(t.reported as ChargeParts) } : statutoryCharges(t)));
	const listed = trades.map(hasReport);
	const worked = listed.some((l) => !l);
	const listedSum = perTrade.reduce((s, p, i) => s + (listed[i] ? sum(p) : 0), 0);
	const workedSum = perTrade.reduce((s, p, i) => s + (listed[i] ? 0 : sum(p)), 0);
	// What the trades the broker did not itemise must account for.
	const left = total - listedSum;
	const spread = (amount: number, among: (i: number) => boolean, put: (i: number, share: number) => void) => {
		const value = trades.reduce((s, t, i) => s + (among(i) ? Math.abs(t.value) : 0), 0);
		const count = trades.filter((_, i) => among(i)).length;
		trades.forEach((t, i) => {
			if (among(i)) put(i, amount * (value > 0 ? Math.abs(t.value) / value : 1 / count));
		});
	};

	if (!worked) {
		// Every fill itemised: a difference from the bill is something else on it.
		if (Math.abs(left) >= 0.005)
			spread(left, () => true, (i, share) => add(perTrade[i] as ChargeParts, "other", share));
	} else if (left >= workedSum) {
		// The rest is the broker's: brokerage, and the GST on it.
		spread(
			left - workedSum,
			(i) => !listed[i],
			(i, share) => {
				const gst = ratesOn(trades[i]?.date ?? "", null).gst;
				add(perTrade[i] as ChargeParts, "brokerage", share / (1 + gst));
				add(perTrade[i] as ChargeParts, "gst", share - share / (1 + gst));
			},
		);
	} else {
		// Less than the rates say (a day's rounding, an exemption): the worked-out parts give way.
		const by = workedSum > 0 ? Math.max(0, left) / workedSum : 0;
		trades.forEach((_, i) => {
			if (!listed[i]) perTrade[i] = scaled(perTrade[i] as ChargeParts, by);
		});
		if (left < 0) spread(left, () => true, (i, share) => add(perTrade[i] as ChargeParts, "other", share));
	}

	const parts: ChargeParts = {};
	for (const p of perTrade) for (const kind of TRADE_CHARGE_KINDS) if (p[kind]) add(parts, kind, p[kind] as number);
	return { parts, perTrade, worked };
}

/**
 * For each trade, the part of it bought and sold back the same day in the
 * same share (0–1). Those shares never reach the demat account and are taxed
 * as intraday.
 */
export function intradayShares(
	trades: readonly { date: string; instrumentId: string; side: "buy" | "sell"; quantity: number }[],
): number[] {
	const day = new Map<string, { bought: number; sold: number }>();
	for (const t of trades) {
		const key = `${t.date}|${t.instrumentId}`;
		const d = day.get(key) ?? { bought: 0, sold: 0 };
		if (t.side === "buy") d.bought += Math.abs(t.quantity);
		else d.sold += Math.abs(t.quantity);
		day.set(key, d);
	}
	return trades.map((t) => {
		const d = day.get(`${t.date}|${t.instrumentId}`) as { bought: number; sold: number };
		const matched = Math.min(d.bought, d.sold);
		const side = t.side === "buy" ? d.bought : d.sold;
		return side > 0 ? matched / side : 0;
	});
}
