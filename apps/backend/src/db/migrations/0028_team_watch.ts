import { change } from "../db_script";

// What Kosh's team (the superadmins) is told about. `source_health`: how each
// data source and scheduled job is doing — NSE's price files and
// corporate-actions feed, the fund prices, the list of shares, each broker's
// API, the nightly jobs — so the team hears when one stops working (once per
// outage). `team_digests`: one row per day the team was sent its list of what
// waits on it, so several servers never send it twice.

change(async (db) => {
	await db.createTable("source_health", (t) => ({
		source: t.string(80).primaryKey(),
		/** The last try worked. */
		ok: t.boolean().default(true),
		/** Tries in a row that failed. */
		failures: t.integer().default(0),
		lastError: t.text().nullable(),
		lastCheckedAt: t.timestamp(),
		lastOkAt: t.timestamp().nullable(),
		failingSince: t.timestamp().nullable(),
		/** When the team was told of the outage under way; cleared once it works again. */
		alertedAt: t.timestamp().nullable(),
		createdAt: t.timestamps().createdAt,
		updatedAt: t.timestamps().updatedAt,
	}));
	await db.createTable("team_digests", (t) => ({
		/** The day in India the list was for. */
		day: t.date().primaryKey(),
		/** Things it listed. */
		items: t.integer(),
		createdAt: t.timestamps().createdAt,
		updatedAt: t.timestamps().updatedAt,
	}));
});
