import type { Period } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { BaselineChoice, ViewKind } from "@connected-repo/zod-schemas/users/view.zod";

/**
 * The header: over what time every page is, what the money is compared
 * with, and which kinds of investment count. Set once, kept with the login.
 */
export const VIEW = {
	failed: "Couldn’t change how your money is shown. Try again.",

	/** The header as a whole, for a screen reader. */
	label: "What the page shows",
	periodLabel: "Over what time",
	/** The period's button: "Period 1Y". */
	periodButton: "Period",
	/** The period as the button and the phone's line show it. */
	chip: {
		"1d": "1D",
		"1w": "1W",
		"1m": "1M",
		"3m": "3M",
		"1y": "1Y",
		"2y": "2Y",
		"3y": "3Y",
		"5y": "5Y",
		all: "All",
	} satisfies Record<Period, string>,
	/** Mid-sentence: "Your return over the last month". */
	over: {
		"1d": "on the latest market day",
		"1w": "over the last week",
		"1m": "over the last month",
		"3m": "over the last 3 months",
		"1y": "over the last year",
		"2y": "over the last 2 years",
		"3y": "over the last 3 years",
		"5y": "over the last 5 years",
		all: "since you started",
	} satisfies Record<Period, string>,
	/** "12 Mar 2026 – 4 Jun 2026": days picked on a chart. */
	range: (from: string, to: string): string => `${from} – ${to}`,
	/** Mid-sentence, for days picked: "from 12 Mar 2026 to 4 Jun 2026". */
	overRange: (from: string, to: string): string => `from ${from} to ${to}`,
	clearRange: "Back to the period",
	/** The phone's one line once the header has scrolled away: "1Y · against NIFTY 50 +2 · Equity, Commodity". */
	line: (when: string, compared: string, kinds: string): string => `${when} · against ${compared} · ${kinds}`,
	lineAction: "Change what the page shows",
	/** Under the periods in the menu. */
	rangeHint: "Or drag across a chart to pick days",

	baselines: {
		label: "Compared with",
		/** The header's button: "NIFTY 50", "NIFTY 50 +2". */
		button: (main: string, others: number): string => (others > 0 ? `${main} +${others}` : main),
		title: "What your money is compared with",
		body: "Every “ahead of” and “behind” is against the first one, on the same money and the same dates. The others are shown beside it.",
		main: "First",
		makeMain: "Compare with this first",
		remove: "Take off",
		add: "Add",
		search: "An index, a share, a fund or your own",
		searchLabel: "Find something to compare with",
		nothing: "Nothing by that name. Try a symbol or a few letters of the name.",
		full: "Six at most: take one off to add another.",
		waiting: "Prices on the way",
		kind: {
			index: "Index",
			share: "Share",
			fund: "Fund",
			yours: "Yours",
		} satisfies Record<BaselineChoice["kind"], string>,
	},

	kinds: {
		label: "What counts",
		name: {
			equity: "Equity",
			fno: "F&O",
			commodity: "Commodity",
		} satisfies Record<ViewKind, string>,
		/** Shown under the chips when they cut the money. */
		cashLeftOut: "Only some kinds count, so cash is left out.",
		/** F&O beside one kind only: it cannot be part of a return without the cash. */
		fnoApart: "Only some kinds count: cash is left out, and F&O is shown on its own.",
		/** F&O with equity and commodity: the accounts as their statements show them. */
		fnoCounted: "F&O’s result counts in your return, as your statements show it.",
		fnoOnly: "Only F&O counts: its result is shown on its own.",
		atLeastOne: "Keep at least one.",
	},
} as const;
