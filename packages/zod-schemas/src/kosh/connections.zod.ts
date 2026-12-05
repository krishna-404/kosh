import { z } from "zod";
import { type Broker, brokerZod } from "../enums.zod.js";

/**
 * Broker connections: an account kept up to date from its broker's own API
 * instead of downloaded statements. One connection per broker account; a
 * Kosh login can hold any number of accounts, at the same broker or at
 * different ones, for any of its people — each connects on its own.
 *
 * Every broker here logs in the same way ("API key" apps for individuals):
 *   1. The account holder makes an API key at the broker, giving Kosh's
 *      redirect URL, and pastes the client id, key and secret into Kosh.
 *   2. Kosh starts a login with the key; the browser goes to the broker.
 *   3. The broker sends the browser back to the redirect URL with a token
 *      id, which Kosh exchanges for an access token.
 *   4. While the token lasts, Kosh reads holdings, trade history and the
 *      ledger, and puts them in like an uploaded statement.
 *
 * What differs per broker lives in the backend's connector for it
 * (`modules/connections/brokers/<broker>/`). Secrets never cross the wire
 * back to the browser.
 */

/** Brokers whose accounts can be connected. Both sides read this one list. */
export const CONNECTABLE_BROKERS = ["dhan"] as const satisfies readonly Broker[];
export type ConnectableBroker = (typeof CONNECTABLE_BROKERS)[number];
export const isConnectableBroker = (broker: string): broker is ConnectableBroker =>
	(CONNECTABLE_BROKERS as readonly string[]).includes(broker);

/** How each broker's client id looks, and what to say when it doesn't. */
export const CLIENT_ID_RULES: Record<ConnectableBroker, { pattern: RegExp; message: string }> = {
	dhan: {
		pattern: /^\d{4,20}$/,
		message: "Your Dhan client ID is the number on your Dhan profile page.",
	},
};

const accountIdZod = z.string();

export const appSaveZod = z
	.object({
		accountId: accountIdZod,
		clientId: z.string().trim().min(1, "Enter your client ID.").max(40),
		apiKey: z.string().trim().min(4, "Paste the API key your broker showed you.").max(400),
		apiSecret: z.string().trim().min(4, "Paste the API secret your broker showed you.").max(400),
	});
export type AppSave = z.infer<typeof appSaveZod>;

/** The same, checked against one broker's client id rule — for forms that know the broker. */
export const appSaveForBrokerZod = (broker: ConnectableBroker) =>
	appSaveZod.extend({
		clientId: z.string().trim().regex(CLIENT_ID_RULES[broker].pattern, CLIENT_ID_RULES[broker].message),
	});

export const loginFinishZod = z.object({
	accountId: accountIdZod,
	tokenId: z.string().trim().min(4).max(400),
});

export const syncInputZod = z.object({
	accountId: accountIdZod,
	/** First sync only: how far back to read. Later syncs carry on from the last one. */
	from: z.iso.date().optional(),
});

/** What one part of a sync did. */
export const syncPartZod = z.object({
	added: z.number().int(),
	duplicates: z.number().int(),
	questions: z.number().int(),
	/** Why this part was not put in, when it was not. */
	problem: z.string().nullable(),
});
export type SyncPart = z.infer<typeof syncPartZod>;

export const syncResultZod = z.object({
	ok: z.boolean(),
	/** One sentence for the person. */
	message: z.string(),
	from: z.iso.date().nullable(),
	to: z.iso.date().nullable(),
	trades: syncPartZod.nullable(),
	ledger: syncPartZod.nullable(),
	holdings: syncPartZod.nullable(),
	/**
	 * Rows Kosh left out, by kind: the broker's segment for fills it does not
	 * track (futures and options, commodities, currency), and `SHARE_CREDIT`
	 * for shares credited without a trade (bonus, split, allotment, transfer in).
	 */
	skipped: z.record(z.string(), z.number().int()),
});
export type SyncResult = z.infer<typeof syncResultZod>;

export const CONNECTION_STATES = ["not_set_up", "needs_login", "connected"] as const;
export const connectionStateZod = z.enum(CONNECTION_STATES);
export type ConnectionState = z.infer<typeof connectionStateZod>;

export const connectionZod = z.object({
	accountId: accountIdZod,
	broker: brokerZod,
	/** Whether this account's broker can be connected at all. */
	available: z.boolean(),
	state: connectionStateZod,
	/** Paste this into the broker's "Redirect URL" box when making the API key. */
	redirectUrl: z.string(),
	clientId: z.string().nullable(),
	/** Last four characters of the API key, to tell keys apart. */
	apiKeyEnding: z.string().nullable(),
	/** When the key was saved in Kosh — brokers' keys run out a set time after they were made. */
	appSavedAt: z.number().nullable(),
	/** The name the broker gave for the login, after a login. */
	loggedInAs: z.string().nullable(),
	tokenExpiresAt: z.number().nullable(),
	syncing: z.boolean(),
	lastSyncAt: z.number().nullable(),
	lastSync: syncResultZod.nullable(),
	/** Everything up to this day has been read from the broker. */
	syncedThrough: z.iso.date().nullable(),
	/** Owners set up, log in and disconnect. */
	canManage: z.boolean(),
	/** Anyone who can edit can sync while the login lasts. */
	canSync: z.boolean(),
});
export type Connection = z.infer<typeof connectionZod>;
