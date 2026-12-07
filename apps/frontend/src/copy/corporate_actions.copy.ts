import type {
	ActionState,
	ConfirmationSource,
	HoldingAction,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";

/**
 * Words for splits, bonuses, consolidations, mergers and demergers. Kosh's
 * team decides each one once, the same for every account that held the
 * share: an account's page only shows what touched it, and the review desk
 * is where the team decides. Quantities, dates and amounts arrive already
 * formatted.
 */

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** What each kind of action is called at the start of a line. */
const KIND: Partial<Record<string, string>> = {
	split: "Split",
	bonus: "Bonus",
	consolidation: "Consolidation",
	merger: "Merger",
	demerger: "Demerger",
	extinguishment: "Shares cancelled",
	bonus_other: "Bonus in another security",
	share_credit: "Shares credited",
	dividend: "Dividend",
};

/** "Bonus", "Merger" — or the server's own name for a kind Kosh has no word for, made readable. */
export const kindWord = (actionType: string): string => {
	const known = KIND[actionType];
	if (known) return known;
	const spaced = actionType.replace(/_/g, " ").trim();
	return spaced ? `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}` : "Change";
};

/** The kinds a reviewer can say an action was, with what each does. */
export const HOLDING_KIND: Record<HoldingAction, { label: string; hint: string }> = {
	split: { label: "Split", hint: "More shares, each worth less" },
	bonus: { label: "Bonus", hint: "Free shares added to each holding" },
	consolidation: { label: "Consolidation", hint: "Fewer shares, each worth more" },
	merger: { label: "Merger", hint: "The share becomes another company’s" },
	demerger: { label: "Demerger", hint: "The share stays, and a new company’s shares are added" },
	extinguishment: {
		label: "Shares cancelled",
		hint: "An insolvency plan or a scheme cancels every share and pays nothing: the holding is lost",
	},
};

/** Where an action was confirmed, inside a sentence: "Confirmed by NSE’s announcement and its prices". */
export const SOURCE_IN_WORDS: Record<ConfirmationSource, string> = {
	nse_feed: "NSE’s announcement",
	nse_prices: "NSE’s prices",
	nse_isin_change: "the share’s new code on NSE",
	bse_prices: "BSE’s prices",
	bse_isin_change: "the share’s new code on BSE",
	broker_credit: "a broker’s share credit",
	holdings: "a broker’s holdings statement",
	nse_announcement: "NSE’s notice of the merger",
	market_ratio: "the two shares’ prices",
	superadmin: "Kosh’s team",
};
/** NSE's prices, said after NSE's announcement. */
export const NSE_PRICES_AFTER_FEED = "its prices";

/** The same, standing alone on the review desk. */
export const SOURCE_LABEL: Record<ConfirmationSource, string> = {
	nse_feed: "NSE’s announcement",
	nse_prices: "NSE’s prices",
	nse_isin_change: "A new ISIN on NSE",
	bse_prices: "BSE’s prices",
	bse_isin_change: "A new ISIN on BSE",
	broker_credit: "A broker’s share credit",
	holdings: "A holdings statement",
	nse_announcement: "NSE’s notice of the merger",
	market_ratio: "The two shares’ prices",
	superadmin: "A reviewer",
};

/** On an account's Statements tab: read-only. */
export const ACCOUNT_ACTIONS = {
	title: "Splits, bonuses and mergers",
	subtitle: "They change how many shares you hold. Kosh’s team confirms each one.",
	/** The day it took effect (the ex-date). */
	exDate: (date: string): string => `from ${date}`,
	/** One side of the change: "200 shares". */
	shares: (quantity: string): string => `${quantity} shares`,
	/** One side of a merger's change: "75 BETAX". */
	holding: (quantity: string, symbol: string): string => `${quantity} ${symbol}`,
	/** A demerger's after: the holding stays, the new company's shares are added. */
	plus: (before: string, symbol: string, after: string, counterpart: string): string =>
		`${before} ${symbol} + ${after} ${counterpart}`,
	/** Said to a screen reader where the arrow is: "100 shares became 200 shares". */
	became: "became",
	/** In place of the exchange's words, for one Kosh read from brokers' statements. */
	readFromStatements: (actionType: string, counterpart: string | null): string =>
		actionType === "merger" && counterpart
			? `Merged into ${counterpart}`
			: actionType === "demerger" && counterpart
				? `${counterpart} demerged from it`
				: actionType === "split"
					? "Split"
					: actionType === "bonus"
						? "Bonus shares"
						: "Shares changed",
	/** When the ratio is not known yet. */
	heldGoingIn: (before: string): string => `${before} shares held going in`,
	beingChecked: "Being checked",
	confirmedBy: (sources: string): string => `Confirmed by ${sources}`,
	loadFailed: "Couldn’t load the splits, bonuses and mergers.",
} as const;

type ReviewFilter = ActionState | "all";

const ORIGIN: Partial<Record<string, string>> = {
	nse: "From NSE’s corporate-actions feed",
	evidence: "From a broker’s credit that no announcement explains",
	superadmin: "Entered by a reviewer",
	user: "Recorded on an account by a person",
};

/** The review desk, for Kosh's team. */
export const REVIEW = {
	subtitle:
		"Splits, bonuses, mergers and demergers, decided once for every account that held the share. One applies by itself only when two sources agree, one of them the market. The rest wait here, and aren’t counted until decided.",
	filterLabel: "Which actions",
	filters: {
		review: "Waiting",
		applies: "Applies",
		rejected: "Rejected",
		info: "Kept for the record",
		all: "All",
	} satisfies Record<ReviewFilter, string>,
	state: {
		review: "Waiting",
		applies: "Applies",
		rejected: "Rejected",
		info: "Kept for the record",
	} satisfies Record<ActionState, string>,
	search: "Symbol, name or ISIN",
	searchShort: "Type two letters or more",
	newAction: "New action",
	retry: "Try again",
	loadFailed: "Couldn’t load the actions.",
	forbidden: {
		title: "Only Kosh’s reviewers can see this",
		body: "Splits, bonuses and mergers are decided by Kosh’s team. What touched an account is on its Statements tab.",
	},
	empty: {
		waiting: { title: "Nothing waiting", body: "Every action Kosh knows of has been decided." },
		other: { title: "Nothing here", body: "No action matches what’s chosen." },
	},

	// ─── One action ────────────────────────────────────────────────────
	exDate: (date: string): string => `Ex-date ${date}`,
	recordDate: (date: string): string => `record date ${date}`,
	/** "1 share becomes 2", "10 shares become 1". */
	oneBecomes: (after: string): string => `1 share becomes ${after}`,
	manyBecomeOne: (before: string): string => `${before} shares become 1`,
	/** A merger: "1 share becomes 0.5 BETAX". */
	oneBecomesOf: (after: string, counterpart: string): string =>
		`1 share becomes ${after} ${counterpart}`,
	/** A demerger: "1 share stays, plus 0.2 NEWCO". */
	oneStaysPlus: (after: string, counterpart: string): string =>
		`1 share stays, plus ${after} ${counterpart}`,
	otherCompany: "of the other company",
	newCompany: "of the new company",
	ratioUnknown: "Ratio not known yet",
	cancelled: "Every share is cancelled; nothing is paid",
	perShare: "a share",
	/** After the percentage: "35% of the cost moves to NEWCO". */
	costMoves: (counterpart: string): string => `of the cost moves to ${counterpart}`,
	exchangeSaid: "The exchange’s words",
	why: { review: "Why it waits", other: "Why" },
	confirmedBy: "Confirmed by",
	nothingConfirms: "Nothing confirms it yet.",
	pointsTo: (factor: string): string => `says ${factor}`,
	held: (n: number): string =>
		n === 0
			? "No account held it going into the ex-date"
			: `${n.toLocaleString("en-IN")} ${plural(n, "account", "accounts")} held it going into the ex-date`,
	/** Where the action itself came from; null for a source Kosh has no words for. */
	origin: (source: string): string | null => ORIGIN[source] ?? null,
	decidedBy: (name: string, when: string | null): string =>
		when ? `Decided by ${name} · ${when}` : `Decided by ${name}`,
	decidedNote: (note: string): string => `“${note}”`,
	quoted: (text: string): string => `“${text}”`,

	// ─── Deciding ──────────────────────────────────────────────────────
	applies: "Applies…",
	changeTerms: "Change terms…",
	reject: "Reject…",
	recordOnly: "Record only…",
	actionsFor: (symbol: string, kind: string): string => `${kind} on ${symbol}`,

	terms: {
		titleDecide: (symbol: string): string => `Apply this action on ${symbol}`,
		titleNew: "A new action",
		subtitleNew:
			"One no feed carries — a share listed only on BSE, a merger’s terms. It applies at once.",
		everyone: (n: number, symbol: string): string =>
			n === 0
				? `No account held ${symbol} going into the ex-date, so no holding changes now.`
				: `Holdings change at once in ${n === 1 ? "the 1 account" : `all ${n.toLocaleString("en-IN")} accounts`} that held ${symbol} going into the ex-date.`,
		share: "Share",
		kind: "Kind",
		exDate: "Ex-date",
		exDateHelper: "The first day the share traded on the new terms.",
		factor: "One share becomes",
		factorMerger: "Each share becomes this many of the other company’s",
		factorDemerger: "Each share also gets this many of the new company’s",
		factorHelper: "2 for a 1:1 bonus · 5 for a split from ₹10 to ₹2 · 0.1 for ten into one",
		counterpartMerger: "The company it becomes",
		counterpartDemerger: "The new company",
		cost: "Share of the cost that moves to the new company",
		costHelper:
			"From the scheme: the part of what was paid that now belongs to the new company’s shares.",
		note: "What you read",
		noteHelper: "The filing, the scheme or the exchange’s circular. It is kept with the decision.",
		submitDecide: "It applies",
		submitNew: "Add the action",
		saving: "Saving…",
		cancel: "Cancel",
		problems: {
			share: "Choose the share.",
			kind: "Choose what kind of action it was.",
			exDate: "Give the ex-date.",
			factor: "Give a number above zero, like 2 or 0.5.",
			counterpart: "Choose the company.",
			counterpartSame: "A company can’t become itself. Choose the other company.",
			cost: "Give a percentage from 0 to 100.",
			note: "Say what you read — a few words at least.",
			noteLong: "Keep it under 1,000 characters.",
		},
	},

	note: {
		rejectTitle: (symbol: string): string => `Reject this action on ${symbol}?`,
		rejectBody: "It stops counting anywhere, and Kosh’s own checks won’t bring it back.",
		infoTitle: (symbol: string): string => `Keep this action on ${symbol} for the record?`,
		infoBody: "It stays listed but changes nothing anyone holds.",
		label: "Why",
		helper: "What you read that settles it. It is kept with the decision.",
		reject: "Reject it",
		info: "Keep for the record",
		cancel: "Cancel",
	},

	picker: {
		change: "Change",
		changeLabel: (what: string): string => `Change ${what}`,
		noMatch: "No listed share matches.",
		searching: "Looking…",
		notKnown: "Not in Kosh yet",
		adding: "Adding it to Kosh…",
		addFailed: "Couldn’t add that share.",
		failed: "Couldn’t search the shares.",
		results: (what: string): string => `Shares matching, for ${what}`,
	},

	done: {
		applies: (kind: string, symbol: string): string =>
			`${kind} on ${symbol} applies — holdings follow`,
		rejected: (symbol: string): string => `Rejected — the action on ${symbol} no longer counts`,
		info: (symbol: string): string =>
			`Kept for the record — the action on ${symbol} changes nothing`,
		created: (kind: string, symbol: string): string =>
			`${kind} on ${symbol} added — holdings follow`,
	},
	failed: "Couldn’t save that. Nothing was changed.",
} as const;
