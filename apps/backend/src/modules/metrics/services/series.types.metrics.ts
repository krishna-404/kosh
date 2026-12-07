import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import type { AssetKind } from "@connected-repo/zod-schemas/kosh/assets.zod";
import type { ChargePoint } from "./charge_parts.metrics";

// The shape of one account's day-by-day series (built in
// `series.metrics.service.ts`) and of the points in it.

export interface ExternalFlow {
	id: string;
	date: string;
	/** Signed: + into the account, − out of it. */
	amount: number;
	what:
		| "deposit"
		| "withdrawal"
		| "opening_balance"
		| "bought"
		| "sold"
		// Shares sold in a buyback or an offer, the money paid to the holder's bank.
		| "tendered"
		| "dividend"
		| "manager_fee"
		// An F&O day's net: + F&O added to the cash, − it took from it. F&O is
		// kept apart from shares, so for their figures it is money moved.
		| "fno"
		// Interest, a coupon or rent a hand-entered asset paid out to the person.
		| "income";
}

/** A dividend counted for an account: positive, on the day it is counted. */
export interface DividendPoint {
	id: string;
	instrumentId: string;
	date: string;
	amount: number;
	/** The part of `amount` that is a REIT's or InvIT's capital coming back: not income. */
	capital: number;
	confirmed: boolean;
}

export interface TradePoint {
	date: string;
	instrumentId: string;
	side: "buy" | "sell";
	quantity: number;
	price: number;
	value: number;
	/** Its part of its settlement's bill beyond the trades; unset until a ledger shows it settled. */
	charges?: number;
	/** Sold in a buyback or an offer: the money went to the bank, never through the account. */
	paidToBank?: boolean;
}

export interface DatedAmount {
	date: string;
	amount: number;
}

export interface AccountSeries {
	accountId: string;
	/** First day with anything in it; null for an account with no statements. */
	start: string | null;
	/** Every calendar day from `start` to today. */
	dates: string[];
	/** Holdings at the day's close. */
	securities: Float64Array;
	/** The part of `securities` that is gold or silver (`isCommodity`); the rest is equity. */
	commodity: Float64Array;
	/** The instruments that make up `commodity`. */
	commodityIds: ReadonlySet<string>;
	/** Ledger balance at the end of the day, less trades not yet settled. */
	cash: Float64Array;
	total: Float64Array;
	/** 1 on days when some holding had no market price and was carried at its last trade price. */
	oldPrice: Uint8Array;
	/** Money in and out. From the ledger; from the trades themselves when no ledger is in. */
	flows: ExternalFlow[];
	basis: "ledger" | "trades" | "none";
	trades: TradePoint[];
	/** Brokerage, taxes and charges, as positive amounts on the day they were debited, each with what it was. */
	fees: ChargePoint[];
	interest: DatedAmount[];
	/** F&O's net, day by day, as the ledger shows it (+ made, − lost, charges in it). Also in `flows`. */
	fno: DatedAmount[];
	/**
	 * Dividends, which go to the holder's bank rather than into the account:
	 * each is also in `flows` as money that left on the day it is counted.
	 */
	dividends: DividendPoint[];
	/**
	 * What a fund manager charged from OUTSIDE the account (it is in no
	 * statement): not in `flows`, `fees` or the value — counted only when a
	 * return is asked for after fees.
	 */
	managerFees: ManagerFee[];
	/** What is held today. */
	quantities: Map<string, number>;
	/** Splits, bonuses, mergers and demergers that changed what was held, oldest first. */
	events: HoldingEvent[];
	/** Held today with no market price at all. */
	unpriced: string[];
	/** The newest price date used. */
	pricesAsOf: string | null;
	/** Set for a hand-entered asset: valued from what the person entered, not from prices. */
	asset?: { kind: AssetKind; valuedOn: string | null };
}

export interface ManagerFee {
	date: string;
	amount: number;
	/** Built up since the last bill, not billed yet. */
	accrued: boolean;
}
