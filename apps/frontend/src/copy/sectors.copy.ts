/**
 * Words for the Sectors page: what is held now, by the sector a broker's
 * holdings statement files each share under, each against the main baseline
 * over the header's period. `b` is the baseline's name ("NIFTY 50", "Gold").
 */
export const SECTORS = {
	/** Under the title. */
	subtitle: (b: string): string => `Your scripts by sector, each compared with ${b} over the same days.`,
	title: "Your sectors, weakest first",
	/** "3 of 7 did worse than NIFTY 50", "All 3 …", "None did worse than NIFTY 50". */
	worse: (behind: number, total: number, b: string): string =>
		behind === 0
			? `None did worse than ${b}`
			: behind === total
				? `${total === 1 ? "It" : `All ${total}`} did worse than ${b}`
				: `${behind} of ${total} did worse than ${b}`,
	colSector: "Sector",
	colMove: "Price change",
	colAgainst: (b: string): string => `Against ${b}`,
	colChange: "On your shares",
	/** Under a sector's name: "₹75,500 · 87% of your scripts". */
	shareOf: "of your scripts",
	/** "4 scripts", "1 script". */
	scripts: (count: number): string => (count === 1 ? "1 script" : `${count} scripts`),
	unknown: "No sector given",
	notCounted: "Buying or selling during the period isn’t counted as made or lost.",
	fromStatements: "Sectors are as your broker’s holdings statement names them.",
	noMarket: (b: string): string => `${b}’s prices aren’t in yet, so there’s nothing to compare with.`,
	noScripts: "None of your scripts has a price yet.",
	empty: {
		title: "Nothing held yet",
		body: "Upload a tradebook to see your scripts by sector.",
		action: "Go to accounts",
	},
	loadFailed: "Couldn’t load your sectors. Try again.",
} as const;
