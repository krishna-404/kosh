// Where the money from each sale went: the buys the same person made after
// it. Pure; numbers in, numbers out.
//
// Money is money, so which rupees paid for which buy is a rule, not a fact.
// The rule: a sale's money pays for the next buys, the oldest sale's money
// first, before any new money — so a sale followed by buys elsewhere is read
// as a switch from the one to the other. What no buy has used by today was
// not put back into shares.

import type { LotTrade } from "./lots.js";

/** Part of a buy that a sale's money paid for. */
export interface SwitchSlice {
	instrumentId: string;
	/** The day of the buy. */
	date: string;
	/** The rupees of the sale that went into it. */
	amount: number;
	/** The shares those rupees bought, in that day's terms. */
	quantity: number;
}

export interface SaleSwitch {
	sale: LotTrade;
	/** What its money bought, in the order it was bought. */
	into: SwitchSlice[];
	/** Rupees from it that no buy has used. */
	idle: number;
}

const TINY = 1e-6;

/**
 * Every sale among one person's `trades` (all their accounts together), in
 * order, with the buys its money went into. On one day sales come first, so
 * a buy on the day of a sale is made with its money.
 */
export function switchesOf(trades: readonly LotTrade[]): SaleSwitch[] {
	const ordered = trades
		.map((t, i) => ({ t, i }))
		.sort(
			(a, b) =>
				a.t.date.localeCompare(b.t.date) ||
				(a.t.side === b.t.side ? 0 : a.t.side === "sell" ? -1 : 1) ||
				a.i - b.i,
		);
	const out: SaleSwitch[] = [];
	const unspent: SaleSwitch[] = [];
	for (const { t } of ordered) {
		if (t.side === "sell") {
			if (t.value <= 0) continue;
			const sw: SaleSwitch = { sale: t, into: [], idle: t.value };
			out.push(sw);
			unspent.push(sw);
			continue;
		}
		if (t.value <= 0 || t.quantity <= 0) continue;
		let left = t.value;
		while (left > TINY && unspent.length > 0) {
			const sw = unspent[0] as SaleSwitch;
			const take = Math.min(sw.idle, left);
			sw.into.push({
				instrumentId: t.instrumentId,
				date: t.date,
				amount: take,
				quantity: (t.quantity * take) / t.value,
			});
			sw.idle -= take;
			left -= take;
			if (sw.idle <= TINY) {
				sw.idle = 0;
				unspent.shift();
			}
		}
	}
	return out;
}
