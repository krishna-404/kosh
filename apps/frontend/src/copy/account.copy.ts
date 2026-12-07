import type { AccessLevel, CashFlowClassification } from "@connected-repo/zod-schemas/enums.zod";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { CashFor } from "@connected-repo/zod-schemas/kosh/people.zod";
import { capFirst } from "./baseline.copy";

/**
 * Words for one account's page — its header, its tabs, and the Returns,
 * Holdings and Cash flows tabs. (The "Statements and questions" tab has its
 * own file, `statements.copy.ts`; what a figure means is said by its ⓘ, in
 * `info.copy.ts`.)
 *
 * Never in the UI: role, tenant, grant, permission, ACL, user, revoke,
 * collaborator, entity. Say person, remove, "Can view", "Can edit", "Owner".
 */

const count = (n: number, one: string, many: string): string =>
	`${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

export const ACCOUNT = {
	pageTitle: "Account",
	/** The same quiet line whether it never existed or is no longer shared. */
	notHere: "This account isn’t here. It may have been removed, or it is no longer shared with you.",
	loadFailed: "Couldn’t load this account.",
	retry: "Try again",

	// ─── Header ──────────────────────────────────────────────────────────
	breadcrumb: "Where this account sits",
	from: (name: string): string => `From ${name}`,

	/** The one sentence under the name: what this level lets you do. `ask` is who to turn to. */
	levelSentence: {
		view: (ask: string | null): string =>
			`You can see everything here. To upload or change anything, ask ${ask ?? "an owner"}.`,
		edit: (ask: string | null): string =>
			`You can upload statements, undo your own uploads and answer questions. Sharing is up to ${ask ?? "the owners"}.`,
		owner: (): string =>
			"You can upload statements, answer questions and decide who else sees this account.",
	} satisfies Record<AccessLevel, (ask: string | null) => string>,
	/** The same, for the narrow line beside the badge on a phone. */
	levelShort: {
		view: (ask: string | null): string => `Ask ${ask ?? "an owner"} to change anything`,
		edit: (ask: string | null): string => `Sharing is up to ${ask ?? "the owners"}`,
		owner: (): string => "You decide who else sees it",
	} satisfies Record<AccessLevel, (ask: string | null) => string>,

	addToGroup: "Add to a group",
	uploadStatement: "Upload statement",
	share: "Share",

	// "Add to a group" menu
	groupsTitle: "Your groups",
	groupsNone: "You have no groups yet. A group keeps accounts together your way, and only you see it.",
	groupsLoading: "Loading your groups…",
	groupsFailed: "Couldn’t load your groups.",
	newGroup: "New group",
	addedTo: (account: string, group: string): string => `${account} is now in ${group}`,
	leftGroup: (account: string, group: string): string => `${account} left ${group}`,
	undo: "Undo",
	groupFailed: "Couldn’t change the group. Try again.",

	// ─── Tabs ────────────────────────────────────────────────────────────
	tabsLabel: "Parts of this account",
	tabs: {
		returns: "Returns",
		holdings: "Holdings",
		cash: "Cash flows",
		statements: "Statements and questions",
		entries: "Entries",
	},
	questionsTag: (n: number): string => count(n, "question waiting", "questions waiting"),

	// ─── Shared by the tabs ──────────────────────────────────────────────
	nothingYet: {
		title: "No statements yet",
		/** For someone who can upload. */
		canEdit: (broker: string): string =>
			`Upload a ${broker} statement to see holdings and returns. Tradebook, ledger or holdings work.`,
		/** For someone who can only look. */
		viewer:
			"The owner hasn’t uploaded anything for this account yet. Its holdings and returns appear here once a statement is in.",
	},

	// ─── Returns ─────────────────────────────────────────────────────────
	valueToday: "Value today",
	putIn: "Money put in",
	takenOut: "Money taken out",
	deposits: (n: number): string => count(n, "deposit", "deposits"),
	withdrawals: (n: number): string => count(n, "withdrawal", "withdrawals"),
	/** Under "Money taken out": withdrawals, and dividends when some were paid out to the bank. */
	takenOutHint: (withdrawals: number, dividends: boolean): string =>
		dividends
			? withdrawals > 0
				? `${count(withdrawals, "withdrawal", "withdrawals")} and dividends`
				: "dividends, paid to the bank"
			: count(withdrawals, "withdrawal", "withdrawals"),
	returnXirr: "Return (XIRR)",
	/** "a year, since Apr 2019" */
	aYearFrom: (month: string): string => `a year, since ${month}`,
	growthSoFar: "Growth so far",
	growthFrom: (month: string): string => `in total since ${month}`,
	noRate: "Too early to tell",

	sameMoneyEyebrow: "Same money, other choices",
	sameMoneyTitle: "If the same money had gone elsewhere",
	onlyWhere: "Only where the money went changes.",
	thisAccount: "This account",
	thisShort: "This",
	chartSummary: (parts: readonly string[]): string =>
		`Value over time on the same money. Today: ${parts.join(", ")}.`,
	chartPart: (name: string, value: string): string => `${name} ${value}`,
	/** "On the same money, this account is " · "On the same money, your money is ". */
	onTheSameMoney: (you: string): string => `On the same money, ${you.charAt(0).toLowerCase()}${you.slice(1)} is `,

	// Aside
	questions: {
		/** For someone who can answer. */
		needAnswer: (n: number): string =>
			n === 1 ? "1 question needs an answer" : `${n} questions need an answer`,
		bestGuess: "Until then, Kosh uses its best guess.",
		answerThem: "Answer them",
		/** For someone who can only look. */
		beingChecked: (n: number): string =>
			n === 1 ? "1 line is still being checked" : `${n} lines are still being checked`,
		willConfirm: (n: number): string =>
			`An owner will confirm ${n === 1 ? "it" : "them"}. Until then the return uses Kosh’s best guess, so it may move slightly.`,
	},
	biggestHoldings: "Biggest holdings",
	allHoldings: (n: number): string => (n === 1 ? "The 1 holding" : `All ${n} holdings`),
	noHoldingsNow: "Nothing is held in this account right now.",
	holdingsFailed: "Couldn’t load the holdings.",
	about: "About this account",
	/** Beside the person's own line among the same-money rows. */
	whatHappened: "what happened",
	heldBy: "Held by",
	broker: "Broker",
	lastStatement: "Last statement",
	lastStatementBy: (day: string, who: string): string => `${day}, by ${who}`,
	you: "you",
	noStatementYet: "None yet",
	sharedWithYouBy: "Shared with you by",
	managerFee: "Fund manager’s fee",
	managerFeeNone: "None set",
	managerFeeSee: "See what it comes to",
	managerFeeSet: "Set what the manager is paid",
	/** An account that trades shares and F&O from one cash: whose that cash is (ADR-040). */
	cashFor: {
		label: "Cash in it",
		option: {
			activity: "Kept for F&O while it trades",
			shares: "Always the shares’",
			fno: "Always kept for F&O",
		} satisfies Record<CashFor, string>,
		hint: {
			activity: "For 30 days after an F&O trade the cash is F&O’s; otherwise it waits to buy shares.",
			shares: "Cash counts with the shares, so cash sitting idle lowers their return.",
			fno: "Cash never counts with the shares: only the shares themselves do.",
		} satisfies Record<CashFor, string>,
		change: "Change whose the cash is",
		done: "Changed. Every figure for this account now follows it.",
		failed: "Couldn’t change it. Try again.",
	},
	feeTitle: "Fund manager’s fee",
	holderWide: {
		view: (possessiveName: string): string => `You can view all of ${possessiveName} accounts`,
		edit: (possessiveName: string): string => `You can edit all of ${possessiveName} accounts`,
		owner: (possessiveName: string): string => `You’re an owner of all of ${possessiveName} accounts`,
	} satisfies Record<AccessLevel, (possessiveName: string) => string>,

	// ─── Holdings ────────────────────────────────────────────────────────
	holdings: {
		caption: (b: string): string => `What this account holds, each against ${b}`,
		summary: (n: number): string => count(n, "holding", "holdings"),
		worth: "worth",
		/** "2 ahead of NIFTY 50, 1 behind": over the header's period. */
		aheadBehind: (ahead: number, behind: number, b: string): string => `${ahead} ahead of ${b}, ${behind} behind`,
		includeSold: "Include scripts you’ve sold",
		filterLabel: "Which scripts to list",
		columns: {
			script: "Script",
			quantity: "Quantity",
			price: "Price",
			value: "Value",
			share: "Share of holdings",
			returns: "Return (XIRR)",
			change: "Change",
			vsBaseline: (b: string): string => `Against ${b}`,
		},
		ofHoldings: "of holdings",
		noPriceShort: "no market price yet",
		priceOn: (date: string): string => `on ${date}`,
		noPrice: "No market price yet",
		atLastPaid: "at the price last paid",
		sold: "Sold",
		aYear: "a year",
		/** After a plain change over a window too short for a yearly rate. */
		inTotal: "in total",
		ahead: "ahead",
		behind: "behind",
		level: (b: string): string => `level with ${b}`,
		baselineRate: (rate: string, b: string): string => `${capFirst(b)} ${rate} a year`,
		baselineChange: (rate: string, b: string): string => `${capFirst(b)} ${rate} in total`,
		noCompare: "Can’t be compared yet",
		notHeldThen: "Not held in these days",
		open: (name: string): string => `Open ${name}`,
		noneNow: {
			title: "Nothing held right now",
			body: "Everything this account bought has been sold. Include scripts you’ve sold to see how each did.",
		},
	},

	// ─── Cash flows ──────────────────────────────────────────────────────
	cash: {
		viewLabel: "What to list",
		viewMoney: "Money in and out",
		viewTrades: "Trades",
		viewDividends: "Dividends",
		showLabel: "Which ledger lines",
		showExternal: "Deposits and withdrawals",
		showAll: "Every line",
		lede: "Every line of the broker’s ledger. Only money put in and taken out counts towards the return.",
		totals: "Over the account’s whole life:",
		totalIn: "put in",
		totalOut: "taken out",
		caption: "Ledger lines, newest first",
		columns: {
			date: "Date",
			said: "What the broker wrote",
			took: "What it was",
			moneyIn: "Money in",
			moneyOut: "Money out",
		},
		in: "in",
		out: "out",
		noNarration: "No wording on this line",
		openingNarration: "Already in the account when its ledger starts",
		source: {
			answer: "Answered by a person",
			opening_balance: "Opening balance",
		},
		/** Followed by the other account's name, as a link. */
		sameMoneyAs: "The same money as a line in",
		sameMoneyElsewhere: "The same money as a line in another account",
		loadMore: "Load more",
		loadingMore: "Loading…",
		loadFailed: "Couldn’t load the ledger.",
		moreFailed: "Couldn’t load more. Try again.",
		noExternal:
			"No deposits or withdrawals in what has been uploaded so far. “Every line” shows the rest of the ledger.",
		noLedger: {
			title: "No ledger lines yet",
			canEdit: (broker: string): string =>
				`Upload a ${broker} ledger statement to see the money that went in and out.`,
			viewer: "The owner hasn’t uploaded a ledger for this account yet.",
		},

		tradesCaption: "Trades, newest first",
		tradesTotal: (n: number): string => count(n, "trade", "trades"),
		tradesNewest: ", newest first.",
		tradeColumns: {
			date: "Date",
			script: "Script",
			side: "Buy or sell",
			quantity: "Quantity",
			price: "Price",
			amount: "Amount",
		},
		side: { buy: "Buy", sell: "Sell" },
		tradesFailed: "Couldn’t load the trades.",
		noTrades: {
			title: "No trades yet",
			canEdit: (broker: string): string => `Upload a ${broker} tradebook to see every buy and sell.`,
			viewer: "The owner hasn’t uploaded a tradebook for this account yet.",
		},
	},

	// ─── More about the return ───────────────────────────────────────────
	more: {
		title: "More about the return",
		aYear: "a year",
		notYet: "Not enough history yet",
	},
} as const;

/** What Kosh took a ledger line to be, in the statements tab's own words. */
export const CLASSIFICATION_LABEL: Record<CashFlowClassification, string> = {
	external_deposit: "Money put in from the bank",
	external_withdrawal: "Money taken out to the bank",
	internal_transfer: "Moved to or from another account",
	dividend_receipt: "Dividend",
	fee_external: "A fee paid from outside the account",
	trade_settlement: "Payment for a trade",
	fno: "F&O trading",
	charge: "Charges or fees",
	interest: "Interest",
	other_internal: "Something else inside the account",
};

/** What kind of thing a holding is, under its name. */
export const ASSET_CLASS_LABEL: Record<Holding["assetClass"], string> = {
	stocks: "Stock",
	funds: "Fund",
	gold: "Gold",
	bonds: "Bond",
	deposits: "Deposit",
	property: "Property",
	other: "Other",
};
