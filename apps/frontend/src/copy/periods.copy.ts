/**
 * Words for Holdings' Periods tab: each script held, its gap to the main
 * baseline over every period side by side, and the ones turning weaker.
 * `b` is the baseline's name ("NIFTY 50", "Gold"), from `useBaseline()`.
 */
export const PERIODS_VIEW = {
	tab: "Periods",
	title: "Over each period",
	/** "Points ahead of or behind NIFTY 50, each up to the close on 31 Dec 2026" */
	subtitle: (b: string, to: string): string => `Points ahead of or behind ${b}, each up to the close on ${to}`,
	tableLabel: (b: string): string => `Your scripts, each against ${b} over every period`,
	script: "Script",
	/** A column's name for a screen reader: "1 month, from the close on 30 Nov 2026". */
	columnFrom: (period: string, from: string): string => `${period}, from the close on ${from}`,
	trend: {
		turning: "Turning weaker",
		picking: "Picking up",
	},
	/** "2 of 14 are turning weaker against NIFTY 50." */
	turningCount: (turning: number, total: number, b: string): string =>
		turning === 0
			? `None of your scripts is turning weaker against ${b}.`
			: `${turning} of ${total} ${turning === 1 ? "is" : "are"} turning weaker against ${b}.`,
	/** A period whose gap could not be worked out (no price that far back). */
	noGap: "No price",
	scrollHint: "Swipe sideways for the longer periods.",
	noScripts: "None of your scripts has a price to compare yet.",
	noMarket: (b: string): string => `${b}’s prices aren’t in yet, so there’s nothing to compare with.`,
	loadFailed: "Couldn’t load your scripts over each period. Try again.",
} as const;
