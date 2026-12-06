import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";

/**
 * Words for Holdings and for the page of one investment (a share, fund or
 * ETF; the code calls it a "script", a word the screens never use). Words
 * every money page shares are in `money.copy.ts`.
 */

type AssetClass = Holding["assetClass"];

/** What every investment is judged against. The holdings figures have only this one. */
const NIFTY = "NIFTY";

const investments = (count: number): string => (count === 1 ? "1 investment" : `${count} investments`);
const accounts = (count: number): string => (count === 1 ? "1 account" : `${count} accounts`);

/** The kinds of asset, as a heading ("Stocks · 64%"). "Funds" covers mutual funds and ETFs. */
export const KIND_LABEL: Record<AssetClass, string> = {
	stocks: "Stocks",
	funds: "Funds",
	gold: "Gold",
	bonds: "Bonds",
	other: "Other",
};

/** The kind of one investment, under its name. */
export const KIND_OF_ONE: Record<AssetClass, string> = {
	stocks: "Stock",
	funds: "Fund",
	gold: "Gold",
	bonds: "Bond",
	other: "Other",
};

/** The kinds inside a sentence ("No gold here is behind NIFTY right now."). */
const KIND_IN_SENTENCE: Record<AssetClass, string> = {
	stocks: "stock",
	funds: "fund",
	gold: "gold",
	bonds: "bond",
	other: "other holding",
};

export const HOLDINGS = {
	fallbackSubtitle: "Every share and fund in the accounts you’re looking at.",
	/** "41 investments in 6 accounts." — and, when sold ones are listed too, "…, and 3 more you’ve sold." */
	count: (held: number, accountCount: number, sold = 0): string =>
		`${investments(held)} in ${accounts(accountCount)}${sold > 0 ? `, and ${sold} more you’ve sold` : ""}.`,
	judged: `Each is compared with the same money in ${NIFTY}, on the same dates.`,

	// The make-up card
	makeUpTitle: "What it’s made of",
	makeUpSummary: (parts: readonly string[]): string => `What it’s made of: ${parts.join(", ")}.`,
	kindShare: (kind: string, share: string): string => `${kind} · ${share}`,
	underOne: "under 1%",

	// Filters
	filterLabel: "Ahead of or behind NIFTY",
	all: (count: number): string => `All ${count}`,
	ahead: (count: number): string => `Ahead · ${count}`,
	behind: (count: number): string => `Behind · ${count}`,
	kindFilterLabel: "Kind of asset",
	allKinds: "All types",

	// The table
	tableLabel: "Investments, each against the same money in NIFTY",
	columns: {
		script: "Investment",
		heldIn: "Held in",
		value: "Value",
		returns: "Return",
		vs: `vs ${NIFTY}, same money`,
		effect: "Effect",
	},
	sortBy: (column: string): string => `Sort by ${column}`,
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
	notComparedYet: `Not compared yet: ${NIFTY}’s prices aren’t in.`,
	notComparedShort: "Not compared yet",
	noYearlyRate: "Too early for a yearly return.",

	// Under the table
	showing: (shown: number, total: number): string => `Showing ${shown} of ${total}`,
	sortedBy: {
		effect: "sorted by effect in rupees",
		value: "sorted by value",
		return: "sorted by return",
	},
	includeSold: "Include ones you’ve sold",
	showAll: (count: number): string => `Show all ${count}`,

	// Nothing to show
	emptyScoped: {
		title: "Nothing held here yet",
		body: "The accounts you’re looking at have no statements yet. Upload one from Accounts and people, or look at everything you can see.",
		showEverything: "Show everything you can see",
	},
	nothingHeldNow: {
		title: "Nothing is held right now",
		body: "Everything bought in these accounts has been sold. Include ones you’ve sold to see how each did.",
	},
	noTrades: {
		title: "No shares or funds yet",
		body: "These accounts have statements, but nothing has been bought in them so far.",
	},
	noneBehind: {
		title: `Nothing is behind ${NIFTY} right now`,
		body: `Everything here has done better than the same money in ${NIFTY}.`,
	},
	noneAhead: {
		title: `Nothing is ahead of ${NIFTY} right now`,
		body: `Everything here has done worse than the same money in ${NIFTY}.`,
	},
	noneCompared: {
		title: `Nothing can be compared with ${NIFTY} yet`,
		body: `${NIFTY}’s prices aren’t in yet. Everything is listed under All.`,
	},
	noneOfKind: {
		title: "Nothing matches",
		ahead: (kind: AssetClass): string => `No ${KIND_IN_SENTENCE[kind]} here is ahead of ${NIFTY} right now.`,
		behind: (kind: AssetClass): string => `No ${KIND_IN_SENTENCE[kind]} here is behind ${NIFTY} right now.`,
	},
	showAllScripts: "Show all investments",
} as const;

export const SCRIPT = {
	/** The page's name until the investment's own name has loaded. */
	title: "Investment",
	crumbLabel: "Where this page sits",

	notHere: {
		title: "This investment isn’t here",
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
	trades: (buys: number, sells: number): string => {
		const bought = buys === 1 ? "1 buy" : `${buys} buys`;
		const sold = sells === 1 ? "1 sell" : `${sells} sells`;
		return sells === 0 ? bought : `${bought}, ${sold}`;
	},
	gain: "Gain",
	gainHint: "Today’s value plus sales and dividends, minus buys",
	returns: "Yearly return",
	noReturn: "Too early for a yearly return.",

	// The same money in NIFTY
	sameMoneyEyebrow: "Same money, another choice",
	sameMoneyTitle: `If the same money had gone into ${NIFTY}`,
	sameMoneyBody: "The same buys and sells, on the same dates. Only where the money went changes.",
	thisScript: "This investment",
	nifty: NIFTY,
	aYear: "a year",
	stillWouldBe: {
		before: `The same money in ${NIFTY} would be `,
		more: (amount: string): string => `${amount} more`,
	},
	aheadOf: {
		before: "On the same buys and sells, this is ",
		ahead: (amount: string): string => `${amount} ahead of ${NIFTY}`,
		after: (benchmarkValue: string): string => `, which would be worth ${benchmarkValue}.`,
	},
	soldAhead: {
		before: "You’ve sold all of it. On the same buys and sells you came out ",
		ahead: (amount: string): string => `${amount} ahead of ${NIFTY}`,
	},
	soldBehind: {
		before: `You’ve sold all of it. On the same buys and sells, ${NIFTY} would have left you `,
		more: (amount: string): string => `${amount} more`,
	},
	notCompared: `This can’t be compared with ${NIFTY} yet: ${NIFTY}’s prices aren’t in.`,

	// Price chart
	priceTitle: "Price",
	priceBody: "Closing price since the first buy.",
	priceSeries: "Closing price",
	priceSummary: (name: string, from: string, to: string, first: string, last: string): string =>
		`${name}’s closing price from ${from} to ${to}: from ${first} to ${last}.`,
	noPrices: "No market prices for it yet.",

	// Where it's held
	heldTitle: "Where it’s held",
	since: (month: string): string => `Since ${month}`,
	heldQuantity: (quantity: string): string => `${quantity} held`,
	notHeld: "It isn’t held in any of these accounts now.",

	// About
	aboutTitle: "About it",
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
