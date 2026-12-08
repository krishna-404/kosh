/**
 * Words for the Sold tab of Holdings: every script sold, asked three things.
 * Did it make money — what the sales brought in, with dividends, less what
 * was paid? Did buying and selling it beat the same money in the person's
 * baseline (`b`, mid-sentence: "NIFTY", "gold")? And was selling right — had
 * the shares been kept to today, would they have beaten the portfolio?
 */

const scripts = (count: number): string => (count === 1 ? "1 script" : `${count} scripts`);
const isAre = (count: number): string => (count === 1 ? "is" : "are");

export const SOLD = {
	tabWord: "Sold",
	/** The tab; without a count while it loads. */
	tab: (count?: number): string => (count === undefined ? "Sold" : `Sold · ${count}`),

	// Three questions about the sales: did they make money (`exits`), did
	// buying and selling them do better than the same money in the baseline
	// (`held`), and was selling right (`kept`)?

	// Against the baseline, from each buy to its sale
	held: {
		title: (b: string): string => `While you held them, did they beat ${b}?`,
		ahead: (amount: string): string => `Yes, ${amount} ahead`,
		behind: (amount: string): string => `No, ${amount} behind`,
		level: "Level with it",
		/** Over the bars: where both start. */
		from: (paid: string): string => `You paid ${paid}. Both start the day you bought and end the day you sold.`,
		shares: "Your shares",
		sharesWithDividends: "Your shares, with dividends",
		sameIn: (b: string): string => `The same money in ${b}`,
		aheadCount: (count: number): string => `${scripts(count)} beat it`,
		behindCount: (count: number): string => `${scripts(count)} didn’t`,
		unknown: (count: number, b: string): string =>
			`${scripts(count)} ${isAre(count)} left out: some of the shares were bought before your statements begin, or ${b} has no price for those days.`,
		/** No sale could be compared: either reason may hold. */
		none: (b: string): string =>
			`None of these sales can be compared yet: the shares were bought before your statements begin, or ${b} has no price for those days.`,
		/** The verdict in the ⓘ, after the sum. */
		verdict: (lead: number, amount: string, b: string): string =>
			lead > 0
				? `So while you held them, the shares did ${amount} better than ${b}`
				: lead < 0
					? `So while you held them, the shares did ${amount} worse than ${b}`
					: `So while you held them, the shares did as well as ${b}`,
	},

	// Had they been kept, from the sale to today, against the portfolio and the baseline
	kept: {
		title: "Was selling right?",
		/** The kept shares' change against the portfolio's, in points: "Yes. Kept, they’d be 3.2 pts behind the portfolio". */
		right: (points: string): string => `Yes. Kept, they’d be ${points} behind the portfolio`,
		wrong: (points: string): string => `No. Kept, they’d be ${points} ahead of the portfolio`,
		level: "Kept, they’d be level with the portfolio",
		/** Over the bars: where all three start, and the day they end. */
		from: (soldFor: string, today: string): string =>
			`You sold for ${soldFor}. Each runs from the day you sold to ${today}.`,
		shares: "Your shares, had you kept them",
		portfolio: "The same money in the portfolio",
		sameIn: (b: string): string => `The same money in ${b}`,
		rightCount: (count: number): string => `${scripts(count)} right to sell`,
		wrongCount: (count: number): string => `${scripts(count)} better kept`,
		unknown: (count: number): string =>
			`${scripts(count)} ${isAre(count)} left out: the shares have no price today.`,
		none: "None of the shares sold has a price today, so there’s nothing to compare yet.",
		/** The verdict in the ⓘ, after the sum. */
		verdict: (gap: number, amount: string): string =>
			gap < 0
				? `So selling was right: kept, the shares would be ${amount} behind the portfolio`
				: gap > 0
					? `So keeping them would have been better, by ${amount}`
					: "So selling made no difference",
	},

	// Which sales made money: what they brought in, with dividends, less what was paid
	exits: {
		title: "Did your sales make money?",
		profit: (count: number): string => `${scripts(count)} sold at a profit`,
		loss: (count: number): string => `${scripts(count)} sold at a loss`,
		/** Under the two: dividends count, as part of what the shares brought in. */
		note: "What you got for each sale, plus its dividends, minus what you paid.",
		unknown: (count: number): string =>
			`${scripts(count)} ${isAre(count)} left out: they were bought before your statements begin, so what you paid isn’t known.`,
		filterLabel: "Which sales to list",
		filter: {
			all: (count: number): string => `All · ${count}`,
			profit: (count: number): string => `At a profit · ${count}`,
			loss: (count: number): string => `At a loss · ${count}`,
		},
	},

	// The list
	listLabel: (b: string): string =>
		`Scripts sold: profit or loss, while held against ${b}, and whether selling was right`,
	columns: {
		script: "Script",
		result: "Profit or loss",
		held: (b: string): string => `While held, against ${b}`,
		kept: "If kept, to today",
	},
	stillHeld: "Some still held",
	/** Several sales of one script in one month: "3 sales in Mar 2024". */
	salesIn: (count: number, month: string): string => `${count} sales in ${month}`,
	/** Several sales across months: "2 sales, Mar–May 2025", "2 sales, Mar 2023 – Jul 2024". */
	salesOver: (count: number, from: string, to: string, sameYear: boolean): string =>
		`${count} sales, ${sameYear ? `${from}–${to}` : `${from} – ${to}`}`,
	/** Before the sale: "₹56,913 behind NIFTY". */
	aheadAmount: (amount: string, b: string): string => `${amount} ahead of ${b}`,
	behindAmount: (amount: string, b: string): string => `${amount} behind ${b}`,
	levelWith: (b: string): string => `Level with ${b}`,
	/** What the sales made: "₹12,300 profit", over "Paid ₹1.2 L · +10.3%". */
	profitAmount: (amount: string): string => `${amount} profit`,
	lossAmount: (amount: string): string => `${amount} loss`,
	evenAmount: "No profit or loss",
	paidChange: (paid: string, change: string): string => `Paid ${paid} · ${change}`,
	/** Had it been kept: the verdict by how far its change and the portfolio's lie apart, over "Kept +12% · Portfolio +8% · NIFTY +5%". */
	rightToSell: (points: string): string => `Right to sell, by ${points}`,
	betterKept: (points: string): string => `Better kept, by ${points}`,
	noDifference: "No difference",
	keptChanges: (kept: string, portfolio: string, base: string, b: string): string =>
		`Kept ${kept} · Portfolio ${portfolio} · ${b} ${base}`,
	notKnown: "Not known",
	noPrice: "No price today",
	/** Under a verdict: the two changes it compares. */
	heldChanges: (shares: string, base: string, b: string): string => `Shares ${shares} · ${b} ${base}`,
	/** Under the list, the order it is in: "Showing 9 of 23 · newest sale first". */
	sortedBy: (column: "sold" | "result" | "held" | "kept", dir: "desc" | "asc", b: string): string =>
		({
			sold: { desc: "newest sale first", asc: "oldest sale first" },
			result: { desc: "biggest profit first", asc: "biggest loss first" },
			held: { desc: `furthest ahead of ${b} first`, asc: `furthest behind ${b} first` },
			kept: { desc: "where keeping would have done best first", asc: "where selling did best first" },
		})[column][dir],
	/** Several columns: "biggest loss first, then newest sale first". */
	order: (parts: readonly string[]): string => parts.join(", then "),

	/** Over the totals: "Sales since 7 Dec 2025", "Sales from 1 Mar 2026 to 30 Jun 2026". */
	listed: (when: string): string => `Sales ${when}`,

	// Nothing to show
	/** None in the header's days: "No sales since 7 Dec 2025". */
	noneIn: (when: string) => ({
		title: `No sales ${when}`,
		body: "Nothing was sold in these days. Choose a longer period in the header to see earlier sales.",
	}),
	none: {
		title: "Nothing sold yet",
		body: "Once a share or fund is sold in these accounts, it shows here: whether it made money, whether it beat your baseline, and whether selling was right.",
	},
	seeSold: "See what you sold",
} as const;
