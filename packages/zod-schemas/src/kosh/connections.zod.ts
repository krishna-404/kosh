import { z } from "zod";

/**
 * Broker connections: an account kept up to date from the broker's own API
 * instead of downloaded statements. Today: Dhan (DhanHQ v2, "API key" login).
 *
 * Dhan's flow, for an individual (docs.dhanhq.co/api/v2/authentication):
 *   1. On web.dhan.co → Profile → DhanHQ Trading APIs, the account holder
 *      makes an API key with Kosh's redirect URL. Key and secret last 12 months.
 *   2. Kosh asks Dhan for a consent with the key and secret, and sends the
 *      browser to Dhan's login page.
 *   3. Dhan sends the browser back to the redirect URL with a tokenId, which
 *      Kosh exchanges for an access token. The token lasts about a day.
 *   4. While the token lasts, Kosh reads holdings, trade history and the
 *      ledger, and puts them in like an uploaded statement.
 *
 * Secrets never cross the wire back to the browser.
 */

/** Dhan's client id: digits, as shown on Dhan's profile page. */
export const dhanClientIdZod = z
	.string()
	.trim()
	.regex(/^\d{4,20}$/, "Your Dhan client ID is the number on your Dhan profile page.");

export const dhanAppSaveZod = z.object({
	accountId: z.string(),
	clientId: dhanClientIdZod,
	apiKey: z.string().trim().min(4, "Paste the API key Dhan showed you.").max(400),
	apiSecret: z.string().trim().min(4, "Paste the API secret Dhan showed you.").max(400),
});
export type DhanAppSave = z.infer<typeof dhanAppSaveZod>;

export const dhanLoginFinishZod = z.object({
	accountId: z.string(),
	tokenId: z.string().trim().min(4).max(400),
});

export const dhanSyncInputZod = z.object({
	accountId: z.string(),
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
	/** Fills Kosh does not track (futures and options, commodities, currency), by Dhan segment. */
	skipped: z.record(z.string(), z.number().int()),
});
export type SyncResult = z.infer<typeof syncResultZod>;

export const CONNECTION_STATES = ["not_set_up", "needs_login", "connected"] as const;
export const connectionStateZod = z.enum(CONNECTION_STATES);
export type ConnectionState = z.infer<typeof connectionStateZod>;

export const dhanConnectionZod = z.object({
	accountId: z.string(),
	/** Only Dhan accounts can be connected. */
	available: z.boolean(),
	state: connectionStateZod,
	/** Paste this into Dhan's "Redirect URL" box when making the API key. */
	redirectUrl: z.string(),
	clientId: z.string().nullable(),
	/** Last four characters of the API key, to tell keys apart. */
	apiKeyEnding: z.string().nullable(),
	/** When the key was saved in Kosh — Dhan's keys last 12 months from when they were made. */
	appSavedAt: z.number().nullable(),
	/** The name Dhan gave for the login, after a login. */
	loggedInAs: z.string().nullable(),
	tokenExpiresAt: z.number().nullable(),
	syncing: z.boolean(),
	lastSyncAt: z.number().nullable(),
	lastSync: syncResultZod.nullable(),
	/** Everything up to this day has been read from Dhan. */
	syncedThrough: z.iso.date().nullable(),
	/** Owners set up, log in and disconnect. */
	canManage: z.boolean(),
	/** Anyone who can edit can sync while the login lasts. */
	canSync: z.boolean(),
});
export type DhanConnection = z.infer<typeof dhanConnectionZod>;
