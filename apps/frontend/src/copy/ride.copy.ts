/**
 * The "Here" part of the notes behind "More about the return": each figure
 * worked through on the account's own numbers, beside a small drawing, and
 * set against the benchmarks over the very same days. Figures arrive
 * formatted; every sentence must add up with the figures it quotes.
 */

const days = (n: number): string => (n === 1 ? "1 market day" : `${n.toLocaleString("en-IN")} market days`);

export const RIDE = {
	/** The heading over the benchmarks measured the same way, on the same days. */
	against: "Over the very same days",
	you: "You",

	twr: {
		grew: (from: string, worth: string, rate: string): string =>
			`₹100 kept in from ${from}, with nothing added or taken out, would be ${worth} today: ${rate} a year.`,
		chartName: "₹100 kept in",
		chartSummary: (from: string, to: string, worth: string): string =>
			`₹100 kept in from ${from} would be ${worth} by ${to}.`,
		sameTiming: (xirr: string): string =>
			`Your own money earned ${xirr} a year (XIRR): when you put money in and took it out made almost no difference.`,
		timingCost: (xirr: string, gap: string): string =>
			`Your own money earned ${xirr} a year (XIRR), ${gap} a year less. That gap is timing: more of your money was in during the weaker stretches than during the stronger ones.`,
		timingHelped: (xirr: string, gap: string): string =>
			`Your own money earned ${xirr} a year (XIRR), ${gap} a year more. That gap is timing: more of your money was in during the stronger stretches.`,
	},

	volatility: {
		day: (move: string, amount: string | null): string =>
			amount
				? `A typical day moved about ${move} either way: on what you hold today, about ${amount}.`
				: `A typical day moved about ${move} either way.`,
		year: (low: string, high: string): string =>
			`In about 2 years out of 3, a year’s result lands within one volatility of the average: here, between ${low} and ${high}.`,
		count: (total: number, up: number, down: number): string =>
			`Of ${days(total)}, ${up.toLocaleString("en-IN")} were up and ${down.toLocaleString("en-IN")} down.`,
		extremes: (best: string, bestOn: string, worst: string, worstOn: string): string =>
			`Best day: ${best} on ${bestOn}. Worst day: ${worst} on ${worstOn}.`,
		months: (up: number, total: number): string => `${up} of ${total} months were up.`,
		monthsSummary: (from: string, to: string, up: number, down: number): string =>
			`Each month’s return from ${from} to ${to}: ${up} up, ${down} down.`,
	},

	sharpe: {
		sum: (yearly: string, safe: string, excess: string, swing: string, ratio: string): string[] => [
			`Over these market days your holdings returned ${yearly} a year. A safe deposit pays about ${safe}, so the extra is ${excess}.`,
			`${excess} ÷ ${swing} of swing = ${ratio}.`,
		],
		marketDays:
			"Measured on market days only, so this yearly return can differ a little from the time-weighted return.",
		scale: "Below 0: a safe deposit did better. 0 to 0.5: little reward for the bumps. 0.5 to 1: fair. Above 1: good.",
	},

	sortino: {
		sum: (downside: string, swing: string, excess: string, ratio: string): string[] => [
			`Counting only the bad days, your swing is ${downside} a year, against ${swing} counting every day.`,
			`${excess} ÷ ${downside} = ${ratio}.`,
		],
		moreUp: (sortino: string, sharpe: string): string =>
			`Sortino (${sortino}) is above Sharpe (${sharpe}): more of the swinging was upward, which this ratio does not hold against you.`,
		moreDown: (sortino: string, sharpe: string): string =>
			`Sortino (${sortino}) is not above Sharpe (${sharpe}): falls were a large part of the swinging.`,
		monthsSummary: (down: number, total: number): string =>
			`Each month’s return, the ${down} down months of ${total} in full colour: the falls are what this ratio counts.`,
	},

	fall: {
		path: (peak: string, trough: string, fall: string, left: string): string =>
			`From ${peak} to ${trough} your holdings fell ${fall}: ₹100 became ${left}.`,
		onToday: (amount: string): string => `A fall like that on what you hold today would be about ${amount}.`,
		recovered: (date: string): string => `It was back at that high by ${date}.`,
		notYet: (below: string): string => `It hasn’t climbed back to that high yet: today it is ${below} below it.`,
		chartName: "Below its best so far",
		chartSummary: (fall: string, trough: string): string =>
			`How far below its best so far the money was, over time. The deepest point, ${fall}, was on ${trough}.`,
	},
} as const;
