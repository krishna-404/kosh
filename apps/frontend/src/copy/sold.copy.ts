/**
 * Words for the Sold tab of Holdings: every script sold, set against the
 * same shares kept instead. "Saved" means keeping would have come to less
 * than the sale brought in (dividends in); "cost" means more.
 */

const scripts = (count: number): string => (count === 1 ? "1 script" : `${count} scripts`);

export const SOLD = {
	tabWord: "Sold",
	/** The tab; without a count while it loads. */
	tab: (count?: number): string => (count === undefined ? "Sold" : `Sold · ${count}`),

	// The summary card
	title: "What your sales did",
	saved: (amount: string): string => `Selling has saved you ${amount}`,
	cost: (amount: string): string => `Selling has cost you ${amount}`,
	level: "Selling has come out level",
	soldRow: "What you sold for",
	keptRow: "Kept instead, today",
	soldPart: "Sold for",
	worthPart: "Worth today",
	dividendsPart: "Dividends since",
	/** On the bar: how much more (or less) keeping would have come to. */
	keptMore: (amount: string): string => `${amount} more, kept`,
	keptLess: (amount: string): string => `${amount} less, kept`,
	soldWell: (count: number): string => `${scripts(count)} sold well`,
	soldTooSoon: (count: number): string => `${scripts(count)} sold too soon`,
	unpriced: (count: number): string =>
		`${scripts(count)} with no price today ${count === 1 ? "is" : "are"} left out of the sum.`,
	/** The verdict in the ⓘ, after the sum. */
	verdict: (result: number, amount: string): string =>
		result > 0 ? `So selling has saved you ${amount}` : result < 0 ? `So selling has cost you ${amount}` : "So it’s level",

	// The list
	listLabel: "Scripts sold, each against keeping them",
	columns: {
		script: "Script",
		sold: "Sold",
		soldFor: "Sold for",
		kept: "Kept, today",
		since: "Since sold",
		result: "Saved or cost",
	},
	stillHeld: "Some still held",
	/** Several sales of one script in one month: "3 sales in Mar 2024". */
	salesIn: (count: number, month: string): string => `${count} sales in ${month}`,
	/** Several sales across months: "2 sales, Mar–May 2025", "2 sales, Mar 2023 – Jul 2024". */
	salesOver: (count: number, from: string, to: string, sameYear: boolean): string =>
		`${count} sales, ${sameYear ? `${from}–${to}` : `${from} – ${to}`}`,
	soldFor: (amount: string): string => `Sold for ${amount}`,
	savedAmount: (amount: string): string => `Saved ${amount}`,
	costAmount: (amount: string): string => `Cost ${amount}`,
	levelAmount: "Level",
	/** Under the verdict on a phone: how the kept shares did since. */
	ifKept: (change: string): string => `kept ${change}`,
	noPrice: "No price today",
	sortedBy: "largest first, saved or cost",
	nonePriced: "Nothing you sold has a price today, so there’s nothing to set the sales against yet.",

	// Nothing to show
	none: {
		title: "Nothing sold yet",
		body: "Once a share or fund is sold in these accounts, it shows here beside what keeping it would have come to.",
	},
	seeSold: "See what you sold",
} as const;
