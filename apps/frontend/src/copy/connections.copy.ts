/**
 * Words for keeping a Dhan account up to date from Dhan itself — the card
 * on the account's Statements tab, the setup dialog and the page Dhan sends
 * the browser back to. Words only: dates and names arrive formatted.
 */

const plural = (n: number, one: string, many: string): string =>
	`${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

export const DHAN = {
	title: "Connected to Dhan",
	titleOff: "Bring this account in from Dhan",
	intro:
		"Instead of downloading statements, Kosh can read this account’s trades, ledger and holdings straight from Dhan. Kosh only reads — it can’t place or change orders.",
	notOwner: "An owner of this account can connect it to Dhan.",
	setUp: "Set up",
	logIn: "Log in to Dhan",
	loggingIn: "Opening Dhan…",
	sync: "Sync now",
	firstSync: "Bring in history",
	syncing: "Reading Dhan…",
	changeKey: "Change API key",
	disconnect: "Disconnect",

	tagConnected: "Logged in",
	tagNeedsLogin: "Log in needed",
	tagSyncing: "Syncing",

	loggedInUntil: (who: string | null, until: string) =>
		who ? `Logged in to Dhan as ${who} until ${until}.` : `Logged in to Dhan until ${until}.`,
	needsLogin:
		"Dhan’s logins last about a day. Log in again to bring in what’s new — what’s already here stays.",
	needsLoginNotOwner: "Dhan’s login has run out. An owner of this account needs to log in again.",
	clientLine: (clientId: string, ending: string | null) =>
		ending ? `Dhan client ${clientId} · API key ending ${ending}` : `Dhan client ${clientId}`,
	keyAge: (saved: string) => `Key added ${saved}. Dhan’s API keys last 12 months; make a new one before then.`,
	syncedThrough: (day: string) => `Everything up to ${day} is in.`,
	lastSync: (when: string) => `Last sync ${when}.`,
	everyEvening: "While the login lasts, Kosh also syncs on its own each market day at 7:45 pm.",
	skipped: (n: number) =>
		`${plural(n, "futures, options or commodity fill was", "futures, options or commodity fills were")} left out — Kosh tracks shares, ETFs and funds.`,
	credits: (n: number) =>
		`${plural(n, "share credit", "share credits")} without a trade (a bonus, split, IPO allotment or transfer in) ${n === 1 ? "is" : "are"} left to splits and bonuses and the holdings check, which ask about anything they can’t explain.`,
	notFromDhan:
		"Dhan’s API has shares, ETFs and F&O — not mutual funds, SLBM or the gold vault. Upload those statements, or a CAS, here.",

	setup: {
		title: "Connect to Dhan",
		subtitle: "Takes about two minutes. You’ll need to be logged in to web.dhan.co.",
		step1Title: "1. Make an API key on Dhan",
		step1: [
			"On web.dhan.co, open your profile → DhanHQ Trading APIs.",
			"Choose “Generate Access Token / API Key”, then switch to API Key.",
			"Application name: Kosh. Leave the Postback URL empty.",
		],
		redirectLabel: "Redirect URL — paste this into Dhan exactly",
		copy: "Copy",
		copied: "Redirect URL copied.",
		copyFailed: "Couldn’t copy. Select the address and copy it yourself.",
		step2Title: "2. Paste what Dhan shows you",
		clientId: "Dhan client ID",
		clientIdHelper: "The number at the top of your Dhan profile.",
		apiKey: "API key",
		apiSecret: "API secret",
		secretHelper: "Kept locked on Kosh’s server. Nobody can read it back — not even you.",
		submit: "Save and log in to Dhan",
		saving: "Saving…",
		cancel: "Cancel",
		failed: "Couldn’t save the key. Try again.",
	},

	confirmDisconnect: {
		title: "Disconnect from Dhan?",
		body: "Kosh forgets the API key and the login. Everything already brought in stays; undo it under Uploads if you need to.",
		confirm: "Disconnect",
		done: "Disconnected from Dhan.",
	},

	back: {
		title: "Finishing your Dhan login",
		working: "Checking your login with Dhan…",
		syncing: "Logged in. Bringing in this account from Dhan — the first time can take a minute.",
		noToken: "Dhan didn’t send a login back. Start again from the account.",
		failed: "Dhan didn’t accept the login.",
		toAccount: "Go to the account",
		tryAgain: "Try again",
	},

	failed: "Something went wrong talking to Dhan. Try again.",
} as const;
