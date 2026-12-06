import { daysBetween } from "./flows.js";

// Which of a ledger's settlement lines paid for each trade. Brokers date a
// day's bill differently: Zerodha posts it on the settlement day, a day or
// two after the trade; Dhan posts it on the trade day itself. A bill is the
// trades it settles plus small charges, so the right reading of an account's
// ledger leaves only those charges unexplained — and the wrong one leaves
// the difference between two unrelated days. Both readings are tried and
// the one that leaves less is kept. Pure.

/** How long after a trade its bill may come. */
const SETTLE_WITHIN_DAYS = 7;

export interface SettlingTrade {
	/** YYYY-MM-DD, the day it was traded. */
	date: string;
	/** Price × quantity: + for a buy, − for a sale. */
	signed: number;
}

/** `same_day`: a day's bill is dated the day of its trades. `after`: it comes on a later day. */
export type SettlementDating = "same_day" | "after";

export interface SettlementMatch {
	dating: SettlementDating;
	/** For each trade, in the order given, the day of the bill that paid for it; null when none is in the ledger. */
	settledOn: (string | null)[];
	/** For each bill that settled a trade, what it took beyond its trades (+ is a cost). */
	costs: Map<string, number>;
}

function readAs(
	dating: SettlementDating,
	trades: readonly SettlingTrade[],
	days: readonly string[],
	settlements: ReadonlyMap<string, number>,
): SettlementMatch {
	const settledOn = trades.map(
		(t) =>
			days.find((d) => {
				const gap = daysBetween(t.date, d);
				return (dating === "same_day" ? gap >= 0 : gap > 0) && gap <= SETTLE_WITHIN_DAYS;
			}) ?? null,
	);
	const traded = new Map<string, number>();
	trades.forEach((t, i) => {
		const day = settledOn[i];
		if (day) traded.set(day, (traded.get(day) ?? 0) + t.signed);
	});
	const costs = new Map<string, number>();
	for (const [day, value] of traded) costs.set(day, -(settlements.get(day) ?? 0) - value);
	return { dating, settledOn, costs };
}

const unexplained = (m: SettlementMatch): number => {
	let sum = 0;
	for (const cost of m.costs.values()) sum += Math.abs(cost);
	return sum;
};

/**
 * Pair each trade with the bill that paid for it. `settlements` is each day's
 * settlement total as the ledger has it (− money out, + money in).
 */
export function matchSettlements(
	trades: readonly SettlingTrade[],
	settlements: ReadonlyMap<string, number>,
): SettlementMatch {
	const days = [...settlements.keys()].sort();
	const after = readAs("after", trades, days, settlements);
	const sameDay = readAs("same_day", trades, days, settlements);
	// A tie keeps the settlement day: the older, commoner way.
	return unexplained(sameDay) < unexplained(after) ? sameDay : after;
}
