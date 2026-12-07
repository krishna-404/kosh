/**
 * Words for the Sold tab of Holdings: every script sold, judged twice and
 * apart. While held: the shares against the same money in the person's
 * baseline (`b`, mid-sentence: "NIFTY", "gold"). After the sale: the same
 * shares kept instead, against what the money from the sale went into (the
 * switch), and against the same money in the baseline.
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
		paidOff: (amount: string): string => `Switching has paid off by ${amount}`,
		cost: (amount: string): string => `Switching has cost you ${amount}`,
		level: "Switching has come out level",
		/** Under the answer: the same sales, had the money gone into the baseline. The amount is set in bold. */
		baseline: {
			before: (b: string): string => `Had the money gone into ${b} instead, selling would have `,
			paidOff: (amount: string): string => `paid off by ${amount}`,
			cost: (amount: string): string => `cost you ${amount}`,
			level: "come out level",
		},
		/** Over the bars: where all three start. */
		from: (soldFor: string): string => `${soldFor} sold for, from each sale to today`,
		instead: "What the money went into",
		sameIn: (b: string): string => `Same money in ${b}`,
		kept: "The shares, kept",
		/** Under the bars, when some of the money was never spent on shares. */
		idle: (amount: string): string =>
			`${amount} of it was never spent on shares; it counts as cash, at what it was.`,
		paidOffCount: (count: number): string => `${count === 1 ? "1 switch" : `${count} switches`} paid off`,
		tooSoonCount: (count: number): string => `${scripts(count)} better kept`,
		unpriced: (count: number): string =>
			`${scripts(count)} with no price today ${isAre(count)} left out of the sum.`,
		none: "Nothing you sold, or bought with the money, has a price today, so there’s nothing to set the sales against yet.",
		/** The verdicts in the ⓘ, after the sums. */
		verdict: (result: number, amount: string): string =>
			result > 0
				? `So the switch has paid off by ${amount}`
				: result < 0
					? `So the switch has cost you ${amount}`
					: "So the switch has come out level",
		baselineVerdict: (lead: number, amount: string): string =>
			lead > 0 ? `selling would have paid off by ${amount}` : lead < 0 ? `selling would have cost you ${amount}` : "it would have come out level",
	},

	// The list
	listLabel: (b: string): string =>
		`Scripts sold: while held against ${b}; after the sale, the switch and ${b} against keeping`,
	columns: {
		script: "Script",
		soldFor: "Sold for",
		held: (b: string): string => `While held, against ${b}`,
		switched: "Switch, vs kept",
		afterBaseline: (b: string): string => `Had it gone into ${b}`,
	},
	/** On narrower screens, before the switch's verdict: "Switch into TCS, ITC"; "Not reinvested" when no buy used the money. */
	switchLabel: (into: string | null): string => (into ? `Switch into ${into}` : "Not reinvested"),
	stillHeld: "Some still held",
	/** Several sales of one script in one month: "3 sales in Mar 2024". */
	salesIn: (count: number, month: string): string => `${count} sales in ${month}`,
	/** Several sales across months: "2 sales, Mar–May 2025", "2 sales, Mar 2023 – Jul 2024". */
	salesOver: (count: number, from: string, to: string, sameYear: boolean): string =>
		`${count} sales, ${sameYear ? `${from}–${to}` : `${from} – ${to}`}`,
	soldFor: (amount: string): string => `Sold for ${amount}`,
	aheadAmount: (amount: string): string => `Ahead ${amount}`,
	behindAmount: (amount: string): string => `Behind ${amount}`,
	/** After the sale, against keeping: the switch's, or the baseline's had the money gone into it. */
	paidOffAmount: (amount: string): string => `Paid off ${amount}`,
	costAmount: (amount: string): string => `Cost ${amount}`,
	levelAmount: "Level",
	notKnown: "Not known",
	noPrice: "No price today",
	/** Under a verdict: the two changes it compares. */
	heldChanges: (shares: string, base: string, b: string): string => `${shares} · ${b} ${base}`,
	switchChanges: (kept: string, into: string | null, instead: string): string =>
		into ? `Kept ${kept} · ${into} ${instead}` : `Kept ${kept} · cash ${instead}`,
	afterBaselineChanges: (kept: string, base: string, b: string): string => `Kept ${kept} · ${b} ${base}`,
	/** What a sale's money went into, named: "GAMMAX", "TCS, ITC", "TCS, ITC +2". */
	intoNames: (symbols: readonly string[], more: number): string =>
		`${symbols.join(", ")}${more > 0 ? ` +${more}` : ""}`,
	sortedBy: "newest sale first",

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
		body: "Once a share or fund is sold in these accounts, it shows here: how it did while you held it, and how it has done since.",
	},
	seeSold: "See what you sold",
} as const;
