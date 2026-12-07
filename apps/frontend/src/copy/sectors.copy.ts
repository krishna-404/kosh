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
	/** A script whose prices start inside the period: "Compared from its first price, 28 Jun 2024". */
	since: (date: string): string => `Compared from its first price, ${date}`,
	colSector: "Sector",
	colMove: "Price change",
	colAgainst: (b: string): string => `Against ${b}`,
	colChange: "On your shares",
	/** Under a sector's name: "₹75,500 · 87% of your scripts". */
	shareOf: "of your scripts",
	/** "4 scripts", "1 script". */
	scripts: (count: number): string => (count === 1 ? "1 script" : `${count} scripts`),
	unknown: "No sector given",
	/** "NIFTY IT (through Some Nifty IT ETF)", or the fund's own name when it stands for no index. */
	indexName: (index: { name: string; through: string | null }): string =>
		index.through ? `${index.name} (through ${index.through})` : index.name,
	/** Before a gap: "Against NIFTY IT" → "Against NIFTY IT: 3.9 pts ahead". */
	against: (name: string): string => `Against ${name}:`,
	/** The Holdings switch between one row per share and shares under their sectors. */
	groupLabel: "Show your scripts",
	group: { each: "Each share", bySector: "By sector" },
	/** In a sector's heading: "₹75,500 · price change +7.9%". */
	moveWord: "price change",
	/** Shares in no sector, last when grouped. */
	notKnown: "Sector not known",
	/** A script's page: "In IT." before how it did against IT's index. */
	inSector: (sector: string): string => `In ${sector}.`,
	notCounted: "Buying or selling during the period isn’t counted as made or lost.",
	fromStatements: "Sectors are as your broker’s holdings statement names them, unless Kosh’s team corrected one.",
	noMarket: (b: string): string => `${b}’s prices aren’t in yet, so there’s nothing to compare with.`,
	noScripts: "None of your scripts has a price yet.",
	empty: {
		title: "Nothing held yet",
		body: "Upload a tradebook to see your scripts by sector.",
		action: "Go to accounts",
	},
	loadFailed: "Couldn’t load your sectors. Try again.",
} as const;
