/**
 * Words for the Sold tab of Holdings: every script sold, judged twice and
 * apart. While held: the shares against the same money in the person's
 * baseline (`b`, mid-sentence: "NIFTY", "gold"). After the sale: the same
 * shares kept instead, against the money from the sale kept in the portfolio.
 */

const scripts = (count: number): string => (count === 1 ? "1 script" : `${count} scripts`);
const isAre = (count: number): string => (count === 1 ? "is" : "are");

export const SOLD = {
	tabWord: "Sold",
	/** The tab; without a count while it loads. */
	tab: (count?: number): string => (count === undefined ? "Sold" : `Sold · ${count}`),

	// The card on the time the shares were held
	held: {
		title: "While you held them",
		ahead: (amount: string, b: string): string => `${amount} ahead of ${b}`,
		behind: (amount: string, b: string): string => `${amount} behind ${b}`,
		level: (b: string): string => `Level with ${b}`,
		/** Over the bars: where both start. */
		from: (paid: string): string => `${paid} paid, from the days the shares were bought to the days they were sold`,
		shares: "The shares",
		sharesWithDividends: "The shares, with dividends",
		sameIn: (b: string): string => `Same money in ${b}`,
		aheadCount: (count: number, b: string): string => `${scripts(count)} ahead of ${b}`,
		behindCount: (count: number, b: string): string => `${scripts(count)} behind ${b}`,
		unknown: (count: number, b: string): string =>
			`${scripts(count)} ${isAre(count)} left out: some of the shares were bought before your statements begin, or ${b} has no price for those days.`,
		none: "None of the shares sold were bought within your statements, so there’s nothing to compare yet.",
		/** The verdict in the ⓘ, after the sum. */
		verdict: (lead: number, amount: string, b: string): string =>
			lead > 0
				? `So while you held them, the shares did ${amount} better than ${b}`
				: lead < 0
					? `So while you held them, the shares did ${amount} worse than ${b}`
					: `So while you held them, the shares did as well as ${b}`,
	},

	// The card on the time since the sales
	after: {
		title: "After you sold",
		paidOff: (amount: string): string => `Selling has paid off by ${amount}`,
		cost: (amount: string): string => `Selling has cost you ${amount}`,
		level: "Selling has come out level",
		/** Over the bars: where both start. */
		from: (soldFor: string): string => `${soldFor} sold for, from each sale to today`,
		portfolio: "Kept in your portfolio",
		kept: "The shares, kept",
		paidOffCount: (count: number): string => `${scripts(count)} sold well`,
		tooSoonCount: (count: number): string => `${scripts(count)} sold too soon`,
		unpriced: (count: number): string =>
			`${scripts(count)} with no price today ${isAre(count)} left out of the sum.`,
		none: "Nothing you sold has a price today, so there’s nothing to set the sales against yet.",
		/** The verdict in the ⓘ, after the sum. */
		verdict: (result: number, amount: string): string =>
			result > 0
				? `So selling has paid off by ${amount}`
				: result < 0
					? `So selling has cost you ${amount}`
					: "So selling has come out level",
	},

	// The list
	listLabel: (b: string): string => `Scripts sold: while held against ${b}, after the sale against your portfolio`,
	columns: {
		script: "Script",
		soldFor: "Sold for",
		held: (b: string): string => `While held, vs ${b}`,
		after: "After sale, vs portfolio",
	},
	/** On a phone, before each verdict. */
	heldLabel: "While held",
	afterLabel: "After sale",
	stillHeld: "Some still held",
	/** Several sales of one script in one month: "3 sales in Mar 2024". */
	salesIn: (count: number, month: string): string => `${count} sales in ${month}`,
	/** Several sales across months: "2 sales, Mar–May 2025", "2 sales, Mar 2023 – Jul 2024". */
	salesOver: (count: number, from: string, to: string, sameYear: boolean): string =>
		`${count} sales, ${sameYear ? `${from}–${to}` : `${from} – ${to}`}`,
	soldFor: (amount: string): string => `Sold for ${amount}`,
	aheadAmount: (amount: string): string => `Ahead ${amount}`,
	behindAmount: (amount: string): string => `Behind ${amount}`,
	paidOffAmount: (amount: string): string => `Paid off ${amount}`,
	costAmount: (amount: string): string => `Cost ${amount}`,
	levelAmount: "Level",
	notKnown: "Not known",
	noPrice: "No price today",
	/** Under a verdict: the two changes it compares. */
	heldChanges: (shares: string, base: string, b: string): string => `${shares} · ${b} ${base}`,
	afterChanges: (kept: string, portfolio: string): string => `Kept ${kept} · portfolio ${portfolio}`,
	sortedBy: "newest sale first",

	// Nothing to show
	none: {
		title: "Nothing sold yet",
		body: "Once a share or fund is sold in these accounts, it shows here: how it did while you held it, and how it has done since.",
	},
	seeSold: "See what you sold",
} as const;
