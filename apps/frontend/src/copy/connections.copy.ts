import type { ConnectableBroker, SyncStep } from "@connected-repo/zod-schemas/kosh/connections.zod";

/**
 * Words for keeping an account up to date from its broker's API — the card on
 * the account's Statements tab, the setup dialog and the page the broker
 * sends the browser back to. The words are the same for every broker, with
 * its name and its own facts (how long a login lasts, where its API key is
 * made) filled in from `BROKERS`. Adding a broker: one entry there.
 * Words only: dates and names arrive formatted.
 */

const plural = (n: number, one: string, many: string): string =>
	`${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** What each part of a sync finds, one and many. */
const FOUND: Record<Exclude<SyncStep, "saving">, [string, string]> = {
	holdings: ["holding", "holdings"],
	trades: ["trade", "trades"],
	ledger: ["ledger line", "ledger lines"],
};

/** What differs per broker. */
interface BrokerWords {
	name: string;
	/** How long a login lasts, in words: "about a day". */
	loginLasts: string;
	/** How long an API key lasts: "12 months". */
	keyLasts: string;
	setupSubtitle: string;
	/** How to make the API key at the broker. */
	makeKey: readonly string[];
	clientIdHelper: string;
	/** What this broker's API does not have, and where to get it instead. */
	notFromBroker: string;
}

const BROKERS: Record<ConnectableBroker, BrokerWords> = {
	dhan: {
		name: "Dhan",
		loginLasts: "about a day",
		keyLasts: "12 months",
		setupSubtitle: "Takes about two minutes. You’ll need to be logged in to web.dhan.co.",
		makeKey: [
			"On web.dhan.co, open your profile → DhanHQ Trading APIs.",
			"Choose “Generate Access Token / API Key”, then switch to API Key.",
			"Application name: Kosh. Leave the Postback URL empty.",
		],
		clientIdHelper: "The number at the top of your Dhan profile.",
		notFromBroker:
			"Dhan’s API has shares, ETFs and F&O — not mutual funds, SLBM or the gold vault. Upload those statements, or a CAS, here.",
	},
};

/** All the words for one broker's connection; `null` when the broker isn't known yet (still loading). */
export const connectionWords = (broker: ConnectableBroker | null) => {
	const b = broker ? BROKERS[broker] : null;
	const n = b?.name ?? "your broker";
	return {
		name: n,
		title: `Connected to ${n}`,
		titleOff: `Bring this account in from ${n}`,
		intro: `Instead of downloading statements, Kosh can read this account’s trades, ledger and holdings straight from ${n}. Kosh only reads — it can’t place or change orders.`,
		notOwner: `An owner of this account can connect it to ${n}.`,
		setUp: "Set up",
		connectTo: `Connect to ${n}`,
		/** On an empty tab, for an owner: connecting beats uploading. */
		emptyOwner: `Connect to ${n} and Kosh brings in this account’s trades, ledger and holdings on its own — or upload a statement.`,
		emptyEditor: `An owner can connect this account to ${n} so it keeps itself up to date. Until then, upload a statement.`,
		/** One line under an account's name in lists, and its row in "About this account". */
		stateLine: {
			connected: `Syncing from ${n}`,
			needs_login: `${n} login needed`,
			not_set_up: `Not connected to ${n}`,
		},
		aboutLabel: "Kept up to date",
		logIn: `Log in to ${n}`,
		loggingIn: `Opening ${n}…`,
		sync: "Sync now",
		firstSync: "Bring in history",
		syncing: `Reading ${n}…`,
		changeKey: "Change API key",
		disconnect: "Disconnect",

		tagConnected: "Logged in",
		tagNeedsLogin: "Log in needed",
		tagSyncing: "Syncing",

		loggedInUntil: (who: string | null, until: string) =>
			who ? `Logged in to ${n} as ${who} until ${until}.` : `Logged in to ${n} until ${until}.`,
		needsLogin: `${n}’s logins last ${b?.loginLasts ?? "a while"}. Log in again to bring in what’s new — what’s already here stays.`,
		needsLoginNotOwner: `${n}’s login has run out. An owner of this account needs to log in again.`,
		clientLine: (clientId: string, ending: string | null) =>
			ending ? `${n} client ${clientId} · API key ending ${ending}` : `${n} client ${clientId}`,
		keyAge: (saved: string) =>
			`Key added ${saved}. ${n}’s API keys last ${b?.keyLasts ?? "a limited time"}; make a new one before then.`,
		syncedThrough: (day: string) => `Everything up to ${day} is in.`,
		lastSync: (when: string) => `Last sync ${when}.`,
		everyEvening: "While the login lasts, Kosh also syncs on its own each market day at 7:45 pm.",
		skipped: (count: number) =>
			`${plural(count, "futures, options or commodity fill was", "futures, options or commodity fills were")} left out — Kosh tracks shares, ETFs and funds.`,
		credits: (count: number) =>
			`${plural(count, "share credit", "share credits")} without a trade (a bonus, split, IPO allotment or transfer in) ${count === 1 ? "is" : "are"} left to splits and bonuses and the holdings check, which ask about anything they can’t explain.`,
		notFromBroker: b?.notFromBroker ?? null,

		setup: {
			title: `Connect to ${n}`,
			subtitle: b?.setupSubtitle ?? "",
			step1Title: `1. Make an API key on ${n}`,
			step1: b?.makeKey ?? [],
			redirectLabel: `Redirect URL — paste this into ${n} exactly`,
			copy: "Copy",
			copied: "Redirect URL copied.",
			copyFailed: "Couldn’t copy. Select the address and copy it yourself.",
			step2Title: `2. Paste what ${n} shows you`,
			clientId: `${n} client ID`,
			clientIdHelper: b?.clientIdHelper ?? "",
			apiKey: "API key",
			apiSecret: "API secret",
			secretHelper: "Kept locked on Kosh’s server. Nobody can read it back — not even you.",
			submit: `Save and log in to ${n}`,
			saving: "Saving…",
			cancel: "Cancel",
			failed: "Couldn’t save the key. Try again.",
		},

		confirmDisconnect: {
			title: `Disconnect from ${n}?`,
			body: "Kosh forgets the API key and the login. Everything already brought in stays; undo it under Uploads if you need to.",
			confirm: "Disconnect",
			done: `Disconnected from ${n}.`,
		},

		/** A sync as it runs: the steps, the stretch of days being read, what has been found. */
		progress: {
			/** Before the first report: the request is out. */
			starting: `Asking ${n} for this account…`,
			steps: {
				holdings: "Holdings",
				trades: "Trades",
				ledger: "Ledger",
				saving: "Checking and saving",
			} satisfies Record<SyncStep, string>,
			/** Read out for each step's mark; never shown by colour alone. */
			states: { done: "Done", now: "Under way", to_come: "To come" },
			/** The headline for the step under way: "Reading trades for 1 Apr – 30 Jun 2024 · 2 of 8". */
			reading: (
				step: SyncStep,
				span: string | null,
				place: { index: number; count: number } | null,
			) => {
				if (step === "saving") return "Checking for anything already in, then saving what’s new";
				const what = { holdings: "holdings", trades: "trades", ledger: "the ledger" }[step];
				const base = span ? `Reading ${what} for ${span}` : `Reading ${what}`;
				return place ? `${base} · ${place.index} of ${place.count}` : base;
			},
			/** "1 Apr – 30 Jun 2024", "1 Jan 2023 – today", or one day. */
			span: (s: { from: string; to: string | null; endsToday: boolean }) =>
				s.to === null
					? s.endsToday
						? "today"
						: s.from
					: `${s.from} – ${s.endsToday ? "today" : s.to}`,
			/** What a part has found: "312 trades found". */
			found: (step: Exclude<SyncStep, "saving">, count: number, underWay: boolean) =>
				count === 0
					? underWay
						? "None found yet"
						: "None found"
					: `${plural(count, ...FOUND[step])} found`,
			/** "Covering 1 Jan 2023 – today · 1 min 20 s so far" */
			covering: (span: string, took: string) => `Covering ${span} · ${took} so far`,
			took: (t: { hours: number; minutes: number; seconds: number }) =>
				t.hours > 0
					? `${t.hours} h ${t.minutes} min`
					: t.minutes > 0
						? `${t.minutes} min ${t.seconds} s`
						: `${t.seconds} s`,
			barLabel: "How far this step has got",
			stalled: `This is taking longer than usual — ${n} can be slow to answer at busy times. There’s nothing you need to do; you can leave this page and the sync carries on.`,
		},

		back: {
			title: `Finishing your ${n} login`,
			working: `Checking your login with ${n}…`,
			syncing: `Logged in. Bringing in this account from ${n} — the first time can take a minute.`,
			/** The sync is done and its result is in; the account opens next. */
			done: "Opening the account…",
			noToken: `${n} didn’t send a login back. Start again from the account.`,
			failed: `${n} didn’t accept the login.`,
			toAccount: "Go to the account",
		},

		failed: `Something went wrong talking to ${n}. Try again.`,
	} as const;
};
export type ConnectionWords = ReturnType<typeof connectionWords>;
