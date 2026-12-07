import { z } from "zod";
import { brokerZod, groupKindZod } from "../enums.zod.js";
import { assetKindZod } from "./assets.zod.js";
import { shareRefZod } from "./corporate_actions.zod.js";
import { feeEffectZod } from "./income.zod.js";
import { riskDetailZod } from "./risk.zod.js";

/**
 * Value, returns and "the same money elsewhere" — the contract between the
 * backend and the money screens (docs/kosh/06-build-plan.md, phase 4).
 *
 * Amounts are decimal strings in rupees. Rates are fractions (0.142 is
 * 14.2% a year). A figure is `null` when it cannot honestly be worked out —
 * the screen says why (see `flags`), never shows a zero in its place.
 */

// ─── What is being looked at, over which stretch of time ────────────────

/** A selection of accounts. Always resolved against what the caller can see. */
export const scopeZod = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("everything") }),
	z.object({ kind: z.literal("group"), id: z.string() }),
	z.object({ kind: z.literal("holder"), id: z.string() }),
	z.object({ kind: z.literal("account"), id: z.string() }),
]);
export type Scope = z.infer<typeof scopeZod>;

/**
 * Rolling stretches to the latest close: "1w" is the last 7 days, "1m" the
 * last month. "1d" is the latest market day against the close before it.
 */
export const PERIODS = ["1d", "1w", "1m", "3m", "1y", "3y", "5y", "all"] as const;
export const periodZod = z.enum(PERIODS);

/** The period a person sees until they choose one (ADR-036). */
export const DEFAULT_PERIOD: Period = "1y";
export type Period = z.infer<typeof periodZod>;

const isoDateZod = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Days picked by hand (dragged across a chart): both counted, `from` up to `to`. */
export const dateRangeZod = z
	.object({ from: isoDateZod, to: isoDateZod })
	.refine((r) => r.from <= r.to, { message: "The range ends before it starts." });
export type DateRange = z.infer<typeof dateRangeZod>;

/** The stretch of time asked for: days picked by hand win over the period. */
export const spanInputZod = z.object({
	period: periodZod.default(DEFAULT_PERIOD),
	range: dateRangeZod.nullable().default(null),
});

export const moneyInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	...spanInputZod.shape,
});

// ─── Returns ────────────────────────────────────────────────────────────

const benchmarkResultZod = z.object({
	slug: z.string(),
	name: z.string(),
	/** What stands in for it ("the NAV of a NIFTY 50 index fund"). */
	proxy: z.string(),
	/** The same deposits and withdrawals, put here instead: value today. */
	value: z.string().nullable(),
	/** Its return on the same money. */
	xirr: z.number().nullable(),
	/** Your value minus this one: positive is ahead. */
	ahead: z.string().nullable(),
	/** The day its prices start, when that is after the window does. */
	availableFrom: z.string().nullable(),
});

export const movedZod = z.object({
	/** Value when the window starts ("0.00" from the very start). */
	opening: z.string(),
	putIn: z.string(),
	takenOut: z.string(),
	/** What prices did, before fees. Includes a REIT's or InvIT's capital paid back. */
	priceGains: z.string(),
	/** Income paid out: dividends, and a trust's interest and other income — not its capital paid back. */
	dividends: z.string(),
	interest: z.string(),
	/** Brokerage, taxes and charges, as a positive amount. */
	fees: z.string(),
	/**
	 * Of `takenOut`: dividends, which are paid straight to the holder's bank —
	 * money the account earned (`dividends`, and any trust's capital paid back)
	 * and that left it the same day.
	 */
	dividendsToBank: z.string().optional(),
	/**
	 * What F&O added to (+) or took from (−) the account's cash, while F&O is
	 * kept apart from shares: neither put in, taken out nor earned here. Its
	 * own result is `money.fno`. Absent when F&O counts in the return.
	 */
	fno: z.string().optional(),
	/**
	 * F&O's result over the window, when the header counts it in the return
	 * (`fnoInReturn`): part of what the money made, beside price gains and
	 * dividends. Then `fno` is absent, so nothing counts it twice.
	 */
	fnoGain: z.string().optional(),
	/** How many separate times money was put in, and taken out (dividends not counted). */
	deposits: z.number().int().optional(),
	withdrawals: z.number().int().optional(),
	closing: z.string(),
});

export const trailZod = z.object({
	/** The exact flows the return was solved over, investor's-pocket signs. */
	flows: z.array(
		z.object({ date: z.string(), amount: z.string(), what: z.string(), account: z.string().nullable() }),
	),
	solver: z.string(),
	notes: z.array(z.string()),
});

export const returnsZod = z.object({
	scope: z.object({
		kind: z.enum(["everything", "group", "holder", "account"]),
		label: z.string(),
		accounts: z.number().int(),
	}),
	window: z.object({ from: z.string(), to: z.string(), days: z.number().int() }),
	/** The day the newest price used is from. */
	pricesAsOf: z.string().nullable(),
	value: z.string(),
	/** Money-weighted return a year: your outcome, timing included. */
	xirr: z.number().nullable(),
	/** Time-weighted return a year: how the holdings did, timing removed. */
	twr: z.number().nullable(),
	/** Growth over the whole window, not annualised — for windows under a year. */
	growth: z.number().nullable(),
	benchmarks: z.array(benchmarkResultZod),
	moved: movedZod,
	risk: z.object({
		volatility: z.number().nullable(),
		sharpe: z.number().nullable(),
		sortino: z.number().nullable(),
		maxDrawdown: z
			.object({ fall: z.number(), peak: z.string(), trough: z.string() })
			.nullable(),
		/** Null until there are enough market days to measure the ride at all. */
		detail: riskDetailZod.nullable().optional(),
	}),
	chart: z.object({
		dates: z.array(z.string()),
		you: z.array(z.number()),
		benchmarks: z.array(z.object({ slug: z.string(), values: z.array(z.number().nullable()) })),
		/**
		 * The days money was put into the selection or taken out of it, within
		 * the window, oldest first: deposits and withdrawals only (not F&O, not
		 * dividends, not a transfer between two of its own accounts). Net per
		 * day, + put in and − taken out, with how many movements made it; a day
		 * that nets to nothing is left out.
		 */
		flows: z.array(z.object({ date: z.string(), amount: z.number(), count: z.number().int() })),
	}),
	flags: z.object({
		/** Nothing to show yet: no statements in any account of the selection. */
		empty: z.boolean(),
		/** Accounts valued from trades alone because no ledger is in. */
		accountsWithoutLedger: z.number().int(),
		/** Holdings with no market price at all, carried at their last trade price. */
		unpricedHoldings: z.number().int(),
		/** Days in the window on which some holding had no price yet. */
		daysOnOldPrices: z.number().int(),
		questionsWaiting: z.number().int(),
		/** Under a year: annualised figures swing a lot. */
		shortWindow: z.boolean(),
		/** Prices are still being fetched for the first time. */
		pricesLoading: z.boolean(),
	}),
	/**
	 * Set when a manager's fee is paid from outside the accounts: `xirr` and
	 * each benchmark's `ahead` are then AFTER those fees (the benchmark gets
	 * the fee money too — it is the same money), and this says what they
	 * were before.
	 */
	fees: feeEffectZod.nullable().optional(),
	trail: trailZod,
});
export type Returns = z.infer<typeof returnsZod>;

// ─── Holdings ───────────────────────────────────────────────────────────

/** `deposits` and `property` hold only what people enter by hand (fixed deposits, a flat). */
export const ASSET_CLASSES = ["stocks", "funds", "gold", "bonds", "deposits", "property", "other"] as const;
export const assetClassZod = z.enum(ASSET_CLASSES);

const heldInZod = z.object({
	accountId: z.string(),
	label: z.string(),
	broker: brokerZod,
	quantity: z.string(),
	value: z.string(),
	since: z.string(),
});

export const holdingZod = z.object({
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	isin: z.string().nullable(),
	assetClass: assetClassZod,
	quantity: z.string(),
	/** Null when there is no market price; then `value` is at the last trade price. */
	price: z.string().nullable(),
	priceDate: z.string().nullable(),
	value: z.string(),
	/** Share of the selection's holdings. */
	weight: z.number(),
	/*
	 * From here to `since`, the figures are over the header's window
	 * (`Holdings.window`): its value at the window's start counts as money put
	 * in that day, buys, sells and dividends inside it on their days, its value
	 * at the window's end as money taken out. Over the whole history ("All")
	 * that is every trade since the first buy.
	 */
	/** Its value at the window's start plus what was bought in it, less any capital a REIT or InvIT paid back. */
	invested: z.string(),
	/** Value at the window's end, plus what was sold and the income it paid in it, minus what was invested. */
	gain: z.string(),
	/** A yearly rate (XIRR); null over a window too short for one (`window.yearly`), or when none can be worked out. */
	xirr: z.number().nullable(),
	/** The person's baseline (NIFTY 50 unless they chose another) on the same money and dates. */
	benchmarkXirr: z.number().nullable(),
	/** What that money would be worth in the baseline at the window's end; `effect` = that day's value − this. */
	benchmarkValue: z.string().nullable(),
	effect: z.string().nullable(),
	/**
	 * Over a window too short for a yearly rate: `gain` ÷ the money in it (its
	 * value at the start plus what was bought) — not a yearly rate. Null when
	 * `xirr` is the figure to show.
	 */
	change: z.number().nullable(),
	/** The baseline's `change` on the same money and dates. */
	benchmarkChange: z.number().nullable(),
	/**
	 * The day its figures start from: the window's start when it was held
	 * then, else its first buy in the window. Null when it was not held in it.
	 */
	since: z.string().nullable(),
	heldIn: z.array(heldInZod),
	/** Fully sold: kept so the list can include what was held before. */
	sold: z.boolean(),
	/**
	 * Something entered by hand (a bond, a fixed deposit, a flat): one account,
	 * valued from what was entered on `valuedOn`. Its page is the account's.
	 */
	asset: z
		.object({ accountId: z.string(), kind: assetKindZod, valuedOn: z.string().nullable() })
		.nullable()
		.optional(),
});
export type Holding = z.infer<typeof holdingZod>;

export const holdingsInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	/** With it, the scripts no longer held that were held at some point in the window. */
	includeSold: z.boolean().default(false),
	...spanInputZod.shape,
});

/** The days a list's figures are over: the header's period or the days picked. */
export const figuresWindowZod = z.object({
	/** The day whose close the window starts from ("since 7 Dec 2025"). */
	since: z.string(),
	to: z.string(),
	days: z.number().int(),
	/** The whole history ("All", or a period longer than it): each script's figures are since its first buy. */
	whole: z.boolean(),
	/** Long enough for yearly rates; when false, `change` stands in for `xirr`. */
	yearly: z.boolean(),
});
export type FiguresWindow = z.infer<typeof figuresWindowZod>;

export const holdingsZod = z.object({
	scope: returnsZod.shape.scope,
	pricesAsOf: z.string().nullable(),
	total: z.string(),
	byClass: z.array(z.object({ assetClass: assetClassZod, value: z.string(), weight: z.number() })),
	holdings: z.array(holdingZod),
	ahead: z.number().int(),
	behind: z.number().int(),
	window: figuresWindowZod,
	flags: returnsZod.shape.flags.pick({ unpricedHoldings: true, pricesLoading: true, empty: true }),
});
export type Holdings = z.infer<typeof holdingsZod>;

export const scriptInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	instrumentId: z.string(),
	...spanInputZod.shape,
});

// ─── One script's history ───────────────────────────────────────────────

const shareEventBase = {
	/** A trade's day, an action's or dividend's ex-date, the day a broker credited shares. */
	date: z.string(),
	accountId: z.string(),
	accountLabel: z.string(),
};

/** Everything that happened to one script in one account: what its figures are built from. */
export const shareEventZod = z.discriminatedUnion("kind", [
	z.object({
		...shareEventBase,
		kind: z.literal("trade"),
		side: z.enum(["buy", "sell"]),
		quantity: z.string(),
		price: z.string(),
		value: z.string(),
		/** A trade in another company's shares that became this one (a merger, a demerger): its cost is carried here. */
		of: shareRefZod.nullable(),
		/** Its part of what its settlement took beyond the trades (brokerage, taxes); null before the ledger shows it. */
		charges: z.string().nullable(),
	}),
	z.object({
		...shareEventBase,
		kind: z.literal("action"),
		/** `split`, `bonus`, `consolidation`, `merger`, `demerger`, `extinguishment`, `share_credit`… */
		actionType: z.string(),
		/** `applies`: counted · `review`: being checked by Kosh's team, not counted yet. */
		state: z.enum(["applies", "review"]),
		/** The exchange's words, or the reviewer's summary. */
		announcement: z.string(),
		/** Of the share the action is on, going in; after it (of the other company's, for a merger or demerger). */
		quantityBefore: z.string(),
		quantityAfter: z.string().nullable(),
		/** A merger's or demerger's other company, and which way the shares went: `out` to it, `in` from it. */
		other: shareRefZod.nullable(),
		direction: z.enum(["out", "in"]).nullable(),
	}),
	z.object({
		...shareEventBase,
		kind: z.literal("dividend"),
		quantity: z.string(),
		amountPerShare: z.string(),
		amount: z.string(),
		/** A REIT's or InvIT's capital paid back, within `amount`. */
		capitalAmount: z.string(),
		/** Counted as announced (false: the person's own record of a payment). */
		counted: z.boolean(),
		state: z.enum(["open", "received", "missing"]),
		receivedOn: z.string().nullable(),
	}),
	z.object({
		...shareEventBase,
		/** Shares a broker put in the account without a trade. */
		kind: z.literal("credit"),
		quantity: z.string(),
	}),
]);
export type ShareEvent = z.infer<typeof shareEventZod>;

export const scriptZod = z.object({
	/** Its figures over `window`, as on Holdings. */
	holding: holdingZod,
	window: figuresWindowZod,
	/** Everything that ever happened to it, newest first, whatever the window. */
	history: z.array(shareEventZod),
	/** Its closes over the window, from its first buy when that is later. */
	chart: z.object({ dates: z.array(z.string()), closes: z.array(z.number()) }),
});
export type Script = z.infer<typeof scriptZod>;

// ─── Groups compared ────────────────────────────────────────────────────

const groupRowZod = z.object({
	groupId: z.string(),
	name: z.string(),
	kind: groupKindZod.nullable(),
	accounts: z.number().int(),
	value: z.string(),
	xirr: z.number().nullable(),
	benchmarkXirr: z.number().nullable(),
	/** Percentage points a year ahead of (or behind) the person's baseline on the same money. */
	aheadPoints: z.number().nullable(),
	aheadAmount: z.string().nullable(),
	/** Under a year of history: shown, but not ranked. */
	shortHistory: z.boolean(),
	/** Nothing has been uploaded to any of its accounts: there are no figures at all. */
	empty: z.boolean().optional(),
	/** Calendar years in which it beat the baseline, of those it has a full year for. */
	yearsAhead: z.number().int(),
	yearsCounted: z.number().int(),
	/** Set when a manager's fee is paid from outside its accounts: the figures above are after it. */
	fees: feeEffectZod.nullable().optional(),
});

export const groupsComparedZod = z.object({
	period: periodZod,
	groups: z.array(groupRowZod),
	/** One row per calendar year: each group's return minus the baseline's on the same money. */
	years: z.array(
		z.object({
			year: z.number().int(),
			cells: z.array(
				z.object({
					groupId: z.string(),
					points: z.number().nullable(),
					/** Not a whole year for this group: the year it started in, or the one still running. */
					partial: z.boolean().optional(),
				}),
			),
		}),
	),
	/** Groups share accounts, so their values must never be added up. */
	overlapping: z.boolean(),
});
export type GroupsCompared = z.infer<typeof groupsComparedZod>;

export const whatIfInputZod = z.object({ groupId: z.string(), ...spanInputZod.shape });

/** "What if this group's money had followed another group?" */
export const whatIfZod = z.object({
	groupId: z.string(),
	name: z.string(),
	value: z.string(),
	rows: z.array(
		z.object({
			/** Another group's id, or a benchmark's slug. */
			id: z.string(),
			name: z.string(),
			kind: z.enum(["self", "group", "benchmark"]),
			value: z.string().nullable(),
			/** Why a group has no value here. Groups that share an account with this one are not listed at all. */
			why: z.enum(["started_later", "nothing_uploaded"]).nullable().optional(),
		}),
	),
});
export type WhatIf = z.infer<typeof whatIfZod>;

/** Where prices stand — shown wherever a number depends on them. */
export const marketStatusZod = z.object({
	pricesAsOf: z.string().nullable(),
	lastSyncAt: z.number().nullable(),
	/** What the last fetch did, in a few words. */
	note: z.string().nullable(),
	/** Why the last fetch could not finish; null when it went through. */
	trouble: z.string().nullable().optional(),
	loading: z.boolean(),
});

// ─── Charges ────────────────────────────────────────────────────────────

/**
 * What trading and the demat account cost, by kind: brokerage and the taxes
 * and fees on trades (split from each settlement's bill), DP charges on
 * sales, the demat account's yearly fee, and the rest.
 */
export const CHARGE_KINDS = [
	"brokerage",
	"stt",
	"stamp_duty",
	"exchange_txn",
	"sebi_fee",
	"gst",
	"dp_charge",
	"amc",
	"other",
] as const;
export const chargeKindZod = z.enum(CHARGE_KINDS);
export type ChargeKind = z.infer<typeof chargeKindZod>;

const chargeAmountZod = z.object({
	kind: chargeKindZod,
	amount: z.string(),
	/** Worked out from the rates in force, rather than listed by the broker (the bill it is part of is exact). */
	worked: z.boolean(),
});

export const chargesZod = z.object({
	period: periodZod,
	from: z.string(),
	to: z.string(),
	total: z.string(),
	/** Bought and sold in the period: what the trading costs were on. */
	traded: z.string(),
	/** Most first; kinds with nothing are left out. */
	kinds: z.array(chargeAmountZod),
	/** Financial years (April to March), newest first. */
	years: z.array(z.object({ year: z.string(), total: z.string(), kinds: z.array(chargeAmountZod) })),
	/** The shares trading costs and DP charges were on, most first. */
	shares: z.array(z.object({ instrumentId: z.string(), symbol: z.string(), name: z.string(), amount: z.string() })),
	/** Charges no share is named for: the demat account's fee, and others. */
	unassigned: z.string(),
});
export type Charges = z.infer<typeof chargesZod>;
