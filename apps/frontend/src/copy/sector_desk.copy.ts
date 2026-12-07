/** Words for Kosh's team's desk for sectors (`/superadmin/sectors`). */
export const SECTOR_DESK = {
	subtitle: "What each sector is compared with, and which sector a share is in.",
	loadFailed: "Couldn’t load the sectors.",
	retry: "Try again",
	listTitle: "Sectors and their indices",
	listHint: "A sector is compared with an index fund or ETF that follows its NSE index. Every figure follows a change on its next read.",
	listEmpty: "No share is in a sector yet. Sectors come from Zerodha holdings statements.",
	/** "3 shares traded", "1 share traded". */
	shares: (count: number): string => (count === 1 ? "1 share traded" : `${count} shares traded`),
	noIndex: "Compared with nothing",
	source: {
		default: "Kosh’s default",
		/** "Chosen by asha@example.com on 6 Dec 2026" */
		chosen: (by: string | null, on: string | null): string =>
			["Chosen", by ? `by ${by}` : null, on ? `on ${on}` : null].filter(Boolean).join(" "),
		cleared: "Cleared by Kosh’s team",
		none: "No fund found for it",
	},
	/** "Priced through 4 Dec 2026", or "No price yet". */
	pricedThrough: (day: string | null): string => (day ? `Priced through ${day}` : "No price yet"),
	changeIndex: "Change index",
	index: {
		/** "Compare Pharma with" */
		title: (sector: string): string => `Compare ${sector} with`,
		body: "Pick an index fund or ETF that follows the sector’s NSE index. A fund from AMFI’s list is added to Kosh and priced from the next market sync.",
		search: "Fund, ETF or share",
		searchHelp: "Type 2 letters or more of its name or symbol.",
		searchShort: "Type at least 2 letters.",
		searching: "Searching…",
		noMatch: "Nothing by that name.",
		failed: "Couldn’t search. Try again.",
		results: "Funds and shares to compare with",
		fromAmfi: "From AMFI’s list",
		clear: "Compare with nothing",
		cancel: "Cancel",
		saveFailed: "Couldn’t save the change. Try again.",
	},
	sharesTitle: "A share’s sector",
	sharesHint: "A sector set here wins over the broker’s, until it is cleared.",
	shareSearch: "Share",
	shareSearchHelp: "Type 2 letters or more of its name or symbol, or its ISIN.",
	/** "Broker: IT" */
	brokerSector: (sector: string | null): string => `Broker: ${sector ?? "no sector"}`,
	/** "Set by Kosh’s team: Pharma" */
	chosenSector: (sector: string): string => `Set by Kosh’s team: ${sector}`,
	sectorField: "Sector",
	sectorHelp: "Pick a sector already in use, or type a new one.",
	sectorMissing: "Type a sector.",
	save: "Save sector",
	useBroker: "Use the broker’s sector",
	edit: "Change sector",
	cancel: "Cancel",
} as const;
