import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { capFirst } from "./baseline.copy";

/**
 * Words for Holdings and for the page of one script ("script" is Kosh's word
 * for one share, fund or ETF; its ⓘ says so). Words every money page shares
 * are in `money.copy.ts`.
 */

type AssetClass = Holding["assetClass"];

// Every script is judged against the person's baseline (NIFTY unless they
// chose another): `b` below is its short name, "NIFTY" or "gold".

const scripts = (count: number): string => (count === 1 ? "1 script" : `${count} scripts`);
const accounts = (count: number): string => (count === 1 ? "1 account" : `${count} accounts`);

/** The kinds of asset, as a heading ("Stocks · 64%"). "Funds" covers mutual funds and ETFs. */
export const KIND_LABEL: Record<AssetClass, string> = {
	stocks: "Stocks",
	funds: "Funds",
	gold: "Gold",
	bonds: "Bonds",
	deposits: "Deposits",
	property: "Property",
	other: "Other",
};

/** The kind of one script, under its name. */
export const KIND_OF_ONE: Record<AssetClass, string> = {
	stocks: "Stock",
	funds: "Fund",
	gold: "Gold",
	bonds: "Bond",
	deposits: "Deposit",
	property: "Property",
	other: "Other",
};

/** The kinds inside a sentence ("No gold here is behind NIFTY right now."). */
const KIND_IN_SENTENCE: Record<AssetClass, string> = {
	stocks: "stock",
	funds: "fund",
	gold: "gold",
	bonds: "bond",
	deposits: "deposit",
	property: "property",
	other: "other holding",
};

export const HOLDINGS = {
	fallbackSubtitle: "Every share and fund in the accounts you’re looking at.",
	/** "41 scripts in 6 accounts." — and, when some have been sold outright, "…, and 3 more you’ve sold." */
	count: (held: number, accountCount: number, sold = 0): string =>
		`${scripts(held)} in ${accounts(accountCount)}${sold > 0 ? `, and ${sold} more you’ve sold` : ""}.`,
	/** The header says the period; this says where a script's comparison starts. */
	judged: (b: string, windowed: boolean): string =>
		windowed ? `Each against ${b}, from its first buy if that came during the period.` : `Each against ${b}, from its first buy.`,
	/** Mid-sentence: "since 7 Dec 2025". */
	since: (date: string): string => `since ${date}`,
	/** Under the list: what Return means, since a yearly rate would read three times bigger over 3 months. */
	inTotalNote: "Each return is in total over the period, not a yearly rate.",

	// The make-up card
	makeUpTitle: "What it’s made of",
	makeUpSummary: (parts: readonly string[]): string => `What it’s made of: ${parts.join(", ")}.`,
	kindShare: (kind: string, share: string): string => `${kind} · ${share}`,
	underOne: "under 1%",

	// Filters
	filterLabel: (b: string): string => `Ahead of or behind ${b}`,
	all: (count: number): string => `All ${count}`,
	ahead: (count: number): string => `Ahead · ${count}`,
	behind: (count: number): string => `Behind · ${count}`,
	/** The same tabs on a phone, where the count goes under the word. */
	tabs: { all: "All", ahead: "Ahead", behind: "Behind" },
	kindFilterLabel: "Kind of asset",
	allKinds: "All types",

	// The table
	tableLabel: (b: string): string => `Scripts, each against ${b}`,
	columns: {
		script: "Script",
		heldIn: "Held in",
		value: "Value",
		returns: "Return",
		vs: (b: string): string => `Against ${b}`,
		effect: "Effect",
	},
	sortBy: (column: string): string => `Sort by ${column}`,
	/** On a table that sorts by more than one column at once. */
	sortByMore: (column: string): string =>
		`Sort by ${column}. Hold Shift as you click to sort by it as well, after the columns already chosen.`,
	sortLabel: "Sort by",
	sortChoice: {
		effect: "Effect in rupees",
		value: "Value",
		return: "Return",
	},
	pointsAhead: (points: string): string => `${points} ahead`,
	pointsBehind: (points: string): string => `${points} behind`,
	pointsLevel: "Level",
	sold: "Sold",
	notHeldNow: "Not held now",
	noMarketPrice: "No market price",
	/** In place of the comparison when there is none to show. */
	notComparedYet: (b: string): string => `Not compared yet: ${b}’s prices aren’t in.`,
	notComparedShort: "Not compared yet",
	/** In place of the comparison when the script has no return to compare. */
	noReturn: "No return to work out yet.",
	/** Held now, but bought after the days picked: nothing of it to judge in them. */
	notHeldThen: "Not held in these days",

	// Under the table
	showing: (shown: number, total: number): string => `Showing ${shown} of ${total}`,
	sortedBy: {
		effect: "sorted by effect in rupees",
		value: "sorted by value",
		return: "sorted by return",
	},
	showAll: (count: number): string => `Show all ${count}`,

	// Nothing to show
	emptyScoped: {
		title: "Nothing held here yet",
		body: "The accounts you’re looking at have no statements yet. Upload one from Accounts and people, or look at everything you can see.",
		showEverything: "Show everything you can see",
	},
	nothingHeldNow: {
		title: "Nothing is held right now",
		body: "Everything bought in these accounts has been sold. See what you sold, and what keeping it would have come to.",
	},
	noTrades: {
		title: "No shares or funds yet",
		body: "These accounts have statements, but nothing has been bought in them so far.",
	},
	noneBehind: (b: string) => ({
		title: `Nothing is behind ${b} right now`,
		body: `Everything here has done better than the same money in ${b}.`,
	}),
	noneAhead: (b: string) => ({
		title: `Nothing is ahead of ${b} right now`,
		body: `Everything here has done worse than the same money in ${b}.`,
	}),
	noneCompared: (b: string) => ({
		title: `Nothing can be compared with ${b} yet`,
		body: `${capFirst(b)}’s prices aren’t in yet. Everything is listed under All.`,
	}),
	noneOfKind: {
		title: "Nothing matches",
		ahead: (kind: AssetClass, b: string): string => `No ${KIND_IN_SENTENCE[kind]} here is ahead of ${b} right now.`,
		behind: (kind: AssetClass, b: string): string => `No ${KIND_IN_SENTENCE[kind]} here is behind ${b} right now.`,
	},
	showAllScripts: "Show all scripts",
} as const;

export const SCRIPT = {
	/** The page's name until the script's own name has loaded. */
	title: "Script",
	crumbLabel: "Where this page sits",

	notHere: {
		title: "This script isn’t here",
		body: "None of the accounts you’re looking at has bought or sold it.",
		back: "Back to Holdings",
		lookEverywhere: "Look in everything you can see",
	},

	// Figures
	valueToday: "Value today",
	soldOut: "You’ve sold all of it",
	/** "299 at ₹2,106 each" */
	quantityAt: (quantity: string, price: string): string => `${quantity} at ${price} each`,
	priceOf: (date: string): string => `Price of ${date}`,
	lastPaid: "No market price yet, so this is at the price last paid.",
	invested: "Money invested",
	/** Over a window: what it was worth at the start, plus buys since. */
	moneyIn: "Money in",
	/** "Its value at the start plus buys, since 7 Dec 2025" */
	moneyInHint: (when: string): string => `Its value at the start plus buys, ${when}`,
	trades: (buys: number, sells: number): string => {
		const bought = buys === 1 ? "1 buy" : `${buys} buys`;
		const sold = sells === 1 ? "1 sell" : `${sells} sells`;
		return sells === 0 ? bought : `${bought}, ${sold}`;
	},
	gain: "Gain",
	gainHint: "Today’s value plus sales and dividends, minus buys",
	/** "Made or lost since 7 Dec 2025, sales and dividends included" */
	gainSince: (when: string): string => `Made or lost ${when}, sales and dividends included`,
	returns: "Return",
	/** Beside the return in total: the yearly rate, named as one. */
	xirr: "Yearly rate (XIRR)",
	noXirr: "Too early for a yearly rate.",
	/** "a year, since 7 Dec 2025" */
	aYearSince: (when: string): string => `a year, ${when}`,
	/** "in total, since 24 Dec 2025" */
	inTotal: (when: string | null): string => (when === null ? "in total" : `in total, ${when}`),

	// The same money in the baseline
	sameMoneyEyebrow: "Same money, another choice",
	sameMoneyTitle: (b: string): string => `If the same money had gone into ${b}`,
	sameMoneyBody: "The same buys and sells, on the same dates. Only where the money went changes.",
	/** "Its value at the start and the buys and sells since 7 Dec 2025, on the same dates. …" */
	sameMoneyBodySince: (when: string): string =>
		`Its value at the start and the buys and sells ${when}, on the same dates. Only where the money went changes.`,
	thisScript: "This script",
	aYear: "a year",
	stillWouldBe: {
		before: (b: string): string => `The same money in ${b} would be `,
		more: (amount: string): string => `${amount} more`,
	},
	aheadOf: {
		before: "On the same buys and sells, this is ",
		ahead: (amount: string, b: string): string => `${amount} ahead of ${b}`,
		after: (benchmarkValue: string): string => `, which would be worth ${benchmarkValue}.`,
	},
	soldAhead: {
		before: "You’ve sold all of it. On the same buys and sells you came out ",
		ahead: (amount: string, b: string): string => `${amount} ahead of ${b}`,
	},
	soldBehind: {
		before: (b: string): string => `You’ve sold all of it. On the same buys and sells, ${b} would have left you `,
		more: (amount: string): string => `${amount} more`,
	},
	notCompared: (b: string): string => `This can’t be compared with ${b} yet: ${b}’s prices aren’t in.`,

	// Price chart
	priceTitle: "Price",
	priceBody: "Closing price since the first buy.",
	/** "Closing price since 7 Dec 2025." */
	priceBodySince: (when: string): string => `Closing price ${when}.`,
	priceSeries: "Closing price",
	priceSummary: (name: string, from: string, to: string, first: string, last: string): string =>
		`${name}’s closing price from ${from} to ${to}: from ${first} to ${last}.`,
	noPrices: "No market prices for it yet.",
	/** The baseline's line on the price chart: started at the same price, so the two lines part only as they move. */
	priceBaseline: (b: string): string => `${b}, from the same price`,
	/** Under the chart: "Over these days the price is up 12.0% and NIFTY 50 up 8.0%." */
	priceAgainst: (price: string, b: string, base: string): string =>
		`Over these days the price is ${price} and ${b} ${base}.`,
	/** A change in words: "up 12.0%", "down 3.1%", "level". */
	upBy: (pct: string): string => `up ${pct}`,
	downBy: (pct: string): string => `down ${pct}`,
	level: "level",
	/** The pins under the chart. */
	pricePins: "What you did",
	pricePinsMore: (count: number): string => `and ${count} more`,

	// Where it's held
	heldTitle: "Where it’s held",
	since: (month: string): string => `Since ${month}`,
	heldQuantity: (quantity: string): string => `${quantity} held`,
	notHeld: "It isn’t held in any of these accounts now.",

	// About
	aboutTitle: "About this script",
	symbol: "Symbol",
	kind: "Kind",
	isin: "ISIN",
	shareOfHoldings: "Share of these holdings",
	underTenth: "under 0.1%",

	// Everything that happened to it
	historyTitle: "What happened",
	historySubtitle: "Buys, sells, splits, bonuses, mergers and dividends, newest first.",
	historyFilterLabel: "Show",
	historyFilters: {
		all: "All",
		trades: "Buys and sells",
		actions: "Splits, bonuses, mergers",
		dividends: "Dividends",
	},
	bought: "Bought",
	/** A buy after the first: more of a share already bought. */
	added: "Added",
	sold: "Sold",
	/** "Bought 299 at ₹834.50" */
	tradeLine: (side: string, quantity: string, price: string): string => `${side} ${quantity} at ${price}`,
	/** A trade in a company that became this one: "Bought 150 ALPHAX at ₹430" */
	tradeOfLine: (side: string, quantity: string, symbol: string, price: string): string =>
		`${side} ${quantity} ${symbol} at ${price}`,
	creditLine: (quantity: string): string => `${quantity} shares added by the broker`,
	/** "Dividend of ₹5 a share on 250" */
	dividendLine: (perShare: string, quantity: string): string => `Dividend of ${perShare} a share on ${quantity}`,
	dividendCapital: (amount: string): string => `${amount} of it capital paid back`,
	dividendReceived: (date: string | null): string => (date ? `Reached the bank on ${date}` : "Reached the bank"),
	dividendMissing: "Marked as never received",
	/** Its part of the settlement's bill: brokerage, taxes and fees. */
	tradeCharges: (amount: string): string => `${amount} in charges`,
	ownRecord: "Your own record",
	/** "Bonus: 100 shares became 200" */
	actionChanged: (kind: string, before: string, after: string): string => `${kind}: ${before} shares became ${after}`,
	/** When the ratio is not known yet. */
	actionHeld: (kind: string, before: string): string => `${kind}, on ${before} shares held`,
	cancelled: (before: string): string => `Shares cancelled: ${before} shares became none`,
	/** This share merged into another: "Merged into Gamma Health Care: 150 shares became 1,725 of it" */
	mergedInto: (other: string, before: string, after: string | null): string =>
		after === null ? `Merged into ${other}, on ${before} shares held` : `Merged into ${other}: ${before} shares became ${after} of it`,
	/** Another merged into this one: "From Alpha Ltd’s merger: 150 of its shares became 1,725" */
	mergedFrom: (other: string, before: string, after: string | null): string =>
		after === null
			? `From ${other}’s merger, on ${before} of its shares`
			: `From ${other}’s merger: ${before} of its shares became ${after}`,
	/** This company demerged another: "Demerger: 50 shares of Beta Ltd added" */
	demergedOut: (other: string, after: string | null): string =>
		after === null ? `Demerger of ${other}` : `Demerger: ${after} shares of ${other} added`,
	/** Demerged from another: "Demerged from Alpha Ltd: 50 shares for its 100" */
	demergedFrom: (other: string, before: string, after: string | null): string =>
		after === null ? `Demerged from ${other}` : `Demerged from ${other}: ${after} shares for its ${before}`,
	beingChecked: "Not counted until Kosh’s team confirms it",
	beingCheckedTag: "Being checked",
	showingHistory: (shown: number, total: number): string => `Showing the latest ${shown} of ${total}`,
	showAll: (count: number): string => `Show all ${count}`,
	noHistory: "Nothing has happened to it yet.",
} as const;
