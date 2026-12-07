import type { PlanFile } from "@connected-repo/zod-schemas/kosh/statements.zod";

/**
 * Words for "What Kosh still needs" / "How complete the history is" on an
 * account's Statements tab: the files to download next, and what is in,
 * year by year. Dates and amounts arrive already formatted.
 */

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export const HISTORY = {
	title: "How complete the history is",
	needsTitle: "What Kosh still needs",
	complete: "Complete",
	incomplete: "Incomplete",
	completeBody: "Everything needed for true returns is in, from the account’s first day to today.",
	needsBody: "Returns are Kosh’s best estimate until these files are in.",
	nothingYet: "Nothing is in yet. Upload the ledger and the tradebook from the account’s first day.",
	loadFailed: "Couldn’t load how complete the history is.",

	nextTitle: "Download next",
	alsoTitle: "Also useful",
	/** The file's name for an account at a broker Kosh reads, or any other. */
	file: {
		ledger: "Ledger",
		tradebook: "Tradebook",
		tax_pnl: "Tax P&L",
		holdings: "Holdings",
	} satisfies Record<PlanFile, string>,
	/** The same, for an account filled in with Kosh’s own layout. */
	ownLayoutFile: {
		ledger: "Cash table",
		tradebook: "Trades table",
		tax_pnl: "Tax P&L",
		holdings: "Holdings",
	} satisfies Record<PlanFile, string>,
	/** "Ledger · FY 2021-22" */
	stepTitle: (file: string, when: string): string => `${file} · ${when}`,
	/** "FY 2021-22" */
	financialYear: (year: number): string => `FY ${year}-${String((year + 1) % 100).padStart(2, "0")}`,
	today: "Today’s",
	why: {
		missing: "Nothing is in for these dates.",
		partly: "Lines are missing in these dates.",
		/** "Nothing is in after 16 Oct 2026." */
		since: (date: string): string => `Nothing is in after ${date}. This brings it up to date.`,
		before: "The ledger you have starts with money already in. This shows where it came from.",
		fno: "The ledger shows F&O that year. This says which contracts made it up.",
		holdings: "Kosh checks its own working against it.",
	},
	/** Under the list, for a broker without a guide. */
	datesKept: "Check the dates on your broker’s site before each download: it may keep the ones you chose last time.",

	gridCaption: "What is in, year by year",
	gridTitle: "Year by year",
	year: "Year",
	ledger: "Ledger",
	tradebook: "Tradebook",
	taxPnl: "Tax P&L",
	cell: {
		in: "In",
		missing: "Missing",
		partly: "Partly",
		/** "Up to 16 Oct" */
		upTo: (date: string): string => `Up to ${date}`,
		/** "From 3 Jun" */
		from: (date: string): string => `From ${date}`,
		notNeeded: "Not needed",
		unknown: "Ledger first",
		optional: "Optional",
	},
	/** Shown under a cell, when it helps. */
	note: {
		unknown: "Kosh can tell once that year’s ledger is in.",
		/** "Shares paid for in Jun 2025 and Sep 2025" */
		months: (months: string): string => `Shares paid for in ${months}`,
		/** "2 sales counted from the Tax P&L meanwhile" */
		salesFromTaxPnl: (n: number): string =>
			`${n} ${plural(n, "sale", "sales")} counted from the Tax P&L meanwhile`,
	},

	startsFromZero: "The ledger starts from zero, so nothing came before it.",
	openingExplained: (amount: string, date: string): string =>
		`The ledger starts with ${amount} already in, counted as money put in on ${date}.`,
	holdings: (date: string): string => `Kosh checks its working against the holdings statement for ${date}.`,
} as const;
