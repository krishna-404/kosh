/**
 * Navigation words, from the design's wording board. One place, so the
 * sidebar, the phone tabs, page titles and links never drift apart.
 */
export const NAV = {
	sectionMoney: "Your money",
	sectionPeople: "People and access",
	overview: "Overview",
	/** The arrow at the top of a page, to the page it was opened from. */
	back: "Back",
	holdings: "Holdings",
	pnl: "Profit and loss",
	sectors: "Sectors",
	groups: "Groups",
	accounts: "Accounts and people",
	accountsShort: "Accounts",
	shared: "Shared with me",
	access: "Who can see what",
	activity: "Activity",
	/** Kosh's own team: shown only to its reviewers. */
	sectionTeam: "Kosh’s team",
	reviewActions: "Corporate actions",
	feeds: "Data feeds",
	sectorDesk: "Sectors and indices",
	profile: "Profile and settings",
	signOut: "Sign out",
} as const;

export const ROUTES = {
	overview: "/overview",
	holdings: "/holdings",
	/** Where the money was made and lost, over the header's period. */
	pnl: "/profit-and-loss",
	sectors: "/sectors",
	groups: "/groups",
	accounts: "/accounts",
	shared: "/shared",
	access: "/access",
	activity: "/activity",
	/**
	 * The review desk. Under `/superadmin/`, never `/superadmin` itself: nginx
	 * sends that exact path to the backend's superadmin MCP, not to the app.
	 */
	reviewActions: "/superadmin/actions",
	/** Kosh's team's view of every source and job. */
	feeds: "/superadmin/feeds",
	/** Kosh's team's desk for sectors: each sector's index, a share's sector. */
	sectorDesk: "/superadmin/sectors",
	profile: "/profile",
	notifications: "/profile/notifications",
} as const;

/** One account's own page. */
export const accountPath = (accountId: string): string => `${ROUTES.accounts}/${accountId}`;
/** One account's page on a given tab ("returns", "holdings", "cash", "statements"). */
export const accountTabPath = (accountId: string, tab: string): string => `${accountPath(accountId)}?tab=${tab}`;
/** One script's page (a share, a fund), across the accounts that hold it. */
export const scriptPath = (instrumentId: string): string => `${ROUTES.holdings}/${instrumentId}`;
/** Where an invite link lands. */
export const invitePath = (token: string): string => `/invite/${token}`;

/** Where a signed-in person lands. */
export const HOME = ROUTES.overview;
