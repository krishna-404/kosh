import { describe, expect, it } from "vitest";
import {
	type ChargeableTrade,
	type ChargeParts,
	intradayShares,
	splitTradingCost,
	statutoryCharges,
	TRADE_CHARGE_KINDS,
} from "./trade-charges";

const trade = (over: Partial<ChargeableTrade> = {}): ChargeableTrade => ({
	date: "2025-01-10",
	side: "buy",
	value: 100_000,
	exchange: "NSE",
	intraday: 0,
	reported: null,
	...over,
});
const total = (p: ChargeParts) => TRADE_CHARGE_KINDS.reduce((s, k) => s + (p[k] ?? 0), 0);
const rounded = (p: ChargeParts) =>
	Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round((v ?? 0) * 100) / 100]));

describe("statutoryCharges", () => {
	it("taxes a delivery buy at STT 0.1%, stamp duty 0.015%, NSE 0.00297% from Oct 2024", () => {
		expect(rounded(statutoryCharges(trade()))).toEqual({
			stt: 100,
			stamp_duty: 15,
			exchange_txn: 2.97,
			sebi_fee: 0.1,
			gst: 0.55,
		});
	});

	it("charges no stamp duty on a sale, and STT only on its intraday part's sale", () => {
		const sale = statutoryCharges(trade({ side: "sell", intraday: 1 }));
		expect(rounded(sale)).toMatchObject({ stt: 25, stamp_duty: 0 });
	});

	it("uses the rates in force on the day: NSE's older rate, the state stamp duty before July 2020", () => {
		expect(rounded(statutoryCharges(trade({ date: "2020-03-02" })))).toMatchObject({
			stamp_duty: 10,
			exchange_txn: 3.22,
		});
		expect(rounded(statutoryCharges(trade({ exchange: "BSE" })))).toMatchObject({ exchange_txn: 3.75 });
	});
});

describe("splitTradingCost", () => {
	it("leaves the rest of a bill to the broker: brokerage, and GST on it", () => {
		const split = splitTradingCost(138.62, [trade()]);
		expect(split.worked).toBe(true);
		expect(total(split.parts)).toBeCloseTo(138.62, 6);
		expect(rounded(split.parts)).toMatchObject({ stt: 100, stamp_duty: 15, brokerage: 16.95 });
		expect(split.parts.gst).toBeCloseTo(0.55 + 3.05, 1);
	});

	it("scales the worked-out parts down to a bill smaller than the rates say", () => {
		const split = splitTradingCost(100, [trade()]);
		expect(total(split.parts)).toBeCloseTo(100, 6);
		expect(split.parts.brokerage ?? 0).toBe(0);
		expect(split.parts.stt).toBeLessThan(100);
	});

	it("takes the broker's own list where it gives one, and spreads the rest by value", () => {
		const listed = trade({ value: 50_000, reported: { brokerage: 20, stt: 50, gst: 3.6 } });
		const bare = trade({ value: 100_000, side: "sell" });
		const split = splitTradingCost(73.6 + 103.6 + 10, [listed, bare]);
		expect(split.perTrade[0]).toEqual({ brokerage: 20, stt: 50, gst: 3.6 });
		expect(total(split.perTrade[1] as ChargeParts)).toBeCloseTo(113.6, 6);
		expect(total(split.parts)).toBeCloseTo(187.2, 6);
	});

	it("calls a difference on fully listed fills something else on the bill", () => {
		const split = splitTradingCost(25, [trade({ reported: { stt: 20 } })]);
		expect(split).toMatchObject({ worked: false, parts: { stt: 20, other: 5 } });
	});

	it("makes a bill with no trades to it all 'other'", () => {
		expect(splitTradingCost(12, [])).toEqual({ parts: { other: 12 }, perTrade: [], worked: false });
	});
});

describe("intradayShares", () => {
	it("finds the shares bought and sold back the same day", () => {
		expect(
			intradayShares([
				{ date: "2025-01-10", instrumentId: "A", side: "buy", quantity: 100 },
				{ date: "2025-01-10", instrumentId: "A", side: "sell", quantity: 40 },
				{ date: "2025-01-11", instrumentId: "A", side: "sell", quantity: 60 },
				{ date: "2025-01-10", instrumentId: "B", side: "sell", quantity: 5 },
			]),
		).toEqual([0.4, 1, 0, 0]);
	});
});
