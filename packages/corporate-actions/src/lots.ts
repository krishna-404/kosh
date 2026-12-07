// Which buys each sale took, and what those shares were paid while held.
// Pure; numbers in, numbers out.
//
// A sale takes the oldest shares first (first in, first out, as India's tax
// rules count a sale). A buy is followed through every split, bonus,
// consolidation, merger and demerger until it is sold, keeping the day it
// was bought and what was paid — so a share bought as one company and sold
// as the company it merged into is still matched to that buy.

import { afterFactor, type HoldingEvent } from "./holdings.js";

/** Cash a share paid on each share held going into its ex-date: a dividend, as announced. */
export interface Payout {
	instrumentId: string;
	/** The ex-date, YYYY-MM-DD. */
	date: string;
	perShare: number;
}

export interface LotTrade {
	instrumentId: string;
	/** YYYY-MM-DD */
	date: string;
	side: "buy" | "sell";
	/** Shares, in that day's terms. */
	quantity: number;
	/** Rupees paid or received. */
	value: number;
}

export interface DatedRupees {
	date: string;
	amount: number;
}

export interface SaleLots {
	sale: LotTrade;
	/** What was paid for the shares it took, each on its own buy day. */
	bought: DatedRupees[];
	/** What those shares were paid in dividends while held, each on its ex-date. */
	paid: DatedRupees[];
	/** Shares sold that no buy accounts for: bought before the statements begin. */
	unmatched: number;
}

interface Lot {
	date: string;
	cost: number;
	shares: number;
	paid: DatedRupees[];
}

const TINY = 1e-6;

const scaled = (list: readonly DatedRupees[], f: number): DatedRupees[] =>
	list.map((d) => ({ date: d.date, amount: d.amount * f }));

/**
 * Every sale among `trades`, in order, with the buys it took and the
 * dividends those shares were paid while held.
 *
 * On one day: dividends first (they are paid on what was held going into the
 * ex-date), then splits, bonuses and mergers (which apply at the start of
 * their ex-date), then buys, then sales — so shares bought and sold on the
 * same day are matched to each other.
 */
export function saleLots(
	trades: readonly LotTrade[],
	events: readonly HoldingEvent[],
	payouts: readonly Payout[],
): SaleLots[] {
	type Step =
		| { date: string; order: 0; p: Payout }
		| { date: string; order: 1; e: HoldingEvent }
		| { date: string; order: 2 | 3; t: LotTrade };
	const steps: Step[] = [
		...payouts.map((p): Step => ({ date: p.date, order: 0, p })),
		...events.map((e): Step => ({ date: e.date, order: 1, e })),
		...trades.map((t): Step => ({ date: t.date, order: t.side === "buy" ? 2 : 3, t })),
	];
	// A stable sort: trades on one day keep the order they came in.
	steps.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

	const lots = new Map<string, Lot[]>();
	const out: SaleLots[] = [];
	for (const step of steps) {
		if ("p" in step) pay(lots, step.p);
		else if ("e" in step) apply(lots, step.e);
		else if (step.t.side === "buy")
			lots.set(step.t.instrumentId, [
				...(lots.get(step.t.instrumentId) ?? []),
				{ date: step.t.date, cost: step.t.value, shares: step.t.quantity, paid: [] },
			]);
		else out.push(take(lots, step.t));
	}
	return out;
}

/** A dividend, on every lot of the share held going into its ex-date. */
function pay(lots: Map<string, Lot[]>, payout: Payout): void {
	for (const lot of lots.get(payout.instrumentId) ?? [])
		if (lot.shares > TINY)
			lot.paid.push({ date: payout.date, amount: lot.shares * payout.perShare });
}

/**
 * An event, on every lot of the share. The holding as a whole becomes what
 * `afterFactor` says (whole shares, fractions paid out); each lot keeps its
 * part of it.
 */
function apply(lots: Map<string, Lot[]>, event: HoldingEvent): void {
	const mine = lots.get(event.instrumentId);
	if (!mine || mine.length === 0) return;
	const held = mine.reduce((sum, lot) => sum + lot.shares, 0);
	if (held <= TINY) return;
	const each = afterFactor(held, event.factor) / held;

	if (event.counterpartId === null) {
		for (const lot of mine) lot.shares *= each;
		return;
	}
	const moved: Lot[] = mine.map((lot) => ({
		date: lot.date,
		cost: event.keep ? lot.cost * event.costFraction : lot.cost,
		shares: lot.shares * each,
		// What was paid before a demerger stays with the shares that were paid it.
		paid: event.keep ? [] : lot.paid,
	}));
	if (event.keep) for (const lot of mine) lot.cost *= 1 - event.costFraction;
	else lots.delete(event.instrumentId);
	// The company it became keeps its own lots too, all oldest first.
	const there = [...(lots.get(event.counterpartId) ?? []), ...moved];
	there.sort((a, b) => a.date.localeCompare(b.date));
	lots.set(event.counterpartId, there);
}

/** A sale: the oldest lots first, a lot split where the sale ends inside it. */
function take(lots: Map<string, Lot[]>, sale: LotTrade): SaleLots {
	const bought: DatedRupees[] = [];
	const paid: DatedRupees[] = [];
	let wanted = sale.quantity;
	const mine = lots.get(sale.instrumentId) ?? [];
	while (wanted > TINY && mine.length > 0) {
		const lot = mine[0] as Lot;
		const taken = Math.min(lot.shares, wanted);
		const f = lot.shares > 0 ? taken / lot.shares : 1;
		bought.push({ date: lot.date, amount: lot.cost * f });
		paid.push(...scaled(lot.paid, f));
		wanted -= taken;
		if (lot.shares - taken <= TINY) mine.shift();
		else {
			lot.shares -= taken;
			lot.cost *= 1 - f;
			lot.paid = scaled(lot.paid, 1 - f);
		}
	}
	return { sale, bought, paid, unmatched: wanted > TINY ? wanted : 0 };
}
