import type { Period } from "@connected-repo/zod-schemas/kosh/money.zod";

/**
 * Words every money page shares: the period, the scope picker, the names
 * of what "the same money" is compared with, and the honest caveats.
 * Page-specific words live in that page's own copy file.
 */
export const MONEY = {
	period: {
		"1d": "Latest day",
		"1w": "1 week",
		"1m": "1 month",
		"3m": "3 months",
		"1y": "1 year",
		"2y": "2 years",
		"3y": "3 years",
		"5y": "5 years",
		all: "Since you started",
	} satisfies Record<Period, string>,
	periodLabel: "Period",

	// Scope picker
	everything: "Everything you can see",
	everythingShort: "Everything",
	scopeLabel: "Which accounts",
	scopeGroups: "Your groups",
	scopePeople: "People",
	scopeAccounts: "Accounts",
	allOf: (possessiveName: string): string => `All of ${possessiveName} accounts`,
	accounts: (count: number): string => (count === 1 ? "1 account" : `${count} accounts`),
	scopeGone: "That selection isn’t there any more, so this shows everything you can see.",

	// Returns
	xirr: "Return (XIRR)",
	aYear: "a year",
	sameMoneyIn: (name: string): string => `Same money in ${name}`,
	wouldBe: "would be",
	ahead: "ahead",
	behind: "behind",

	// Chart
	chartShowTable: "Show the numbers",
	chartHideTable: "Hide the numbers",
	chartDate: "Date",
	// The pins under the chart: a day money went in or out.
	chartPins: "Money you put in or took out",
	/** "₹50,000 put in", "₹20,000 taken out", "₹30,000 put in: 3 amounts that day, added up". */
	chartPin: (amount: string, putIn: boolean, count: number): string =>
		`${amount} ${putIn ? "put in" : "taken out"}${count > 1 ? `: ${count} amounts that day, added up` : ""}`,
	/** "and 12 more" — after the first few in a group of pins. */
	chartPinsMore: (count: number): string => `and ${count} more`,
	// Picking a period on the chart
	chartSelectHint:
		"To look at just some dates, drag across the chart, or press and hold first on a phone. With the keyboard, press Enter on the first day and again on the last.",
	/** "3 Nov 2026 to 10 Dec 2026" */
	chartRange: (from: string, to: string): string => `${from} to ${to}`,

	// Honest caveats (from `flags` on the returns)
	pricesAsOf: (date: string): string => `Prices as of ${date}`,
	pricesLoading: "Prices are still coming in. Figures will fill in over the next few minutes.",
	shortWindow: "Less than a year of history, so a yearly return would mislead. This is the growth so far.",
	noLedger: (count: number): string =>
		count === 1
			? "One account has trades but no ledger yet, so deposits are worked out from the trades."
			: `${count} accounts have trades but no ledger yet, so deposits are worked out from the trades.`,
	unpriced: (count: number): string =>
		count === 1 ? "1 holding has no market price yet and is counted at the price last paid." : `${count} holdings have no market price yet and are counted at the price last paid.`,
	questionsWaiting: (count: number): string =>
		count === 1 ? "1 question needs an answer. Until then, figures use Kosh’s best guess." : `${count} questions need an answer. Until then, figures use Kosh’s best guess.`,

	// A fund manager's fee paid from outside the account: every return is after it
	fees: {
		short: (before: string | null): string => (before ? `after fees · ${before} before` : "after fees"),
		full: (total: string, before: string | null): string =>
			before
				? `After the fund manager’s fees (${total} so far). Before fees: ${before} a year.`
				: `After the fund manager’s fees (${total} so far).`,
	},

	loadFailed: "Couldn’t load these figures.",
	retry: "Try again",
} as const;
