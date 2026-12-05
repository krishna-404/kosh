import { change } from "../db_script";

// An account's link to its broker's API (Dhan): sealed key, secret and the
// day's token, the login in progress, and how the last sync went.
change(async (db) => {
	await db.createTable("broker_connections", (t) => ({
		id: t.string(26).primaryKey(),
		accountId: t
			.string(26)
			.foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			})
			.unique(),
		broker: t.enum("broker_enum"),
		clientId: t.string(40).nullable(),
		apiKeySealed: t.text().nullable(),
		apiSecretSealed: t.text().nullable(),
		apiKeyEnding: t.string(8).nullable(),
		appSavedAt: t.timestamp().nullable(),
		appSavedByUserId: t
			.uuid()
			.foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "SET NULL",
			})
			.nullable(),
		consentId: t.string(120).nullable(),
		consentStartedAt: t.timestamp().nullable(),
		consentByUserId: t
			.uuid()
			.foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "SET NULL",
			})
			.nullable(),
		accessTokenSealed: t.text().nullable(),
		tokenExpiresAt: t.timestamp().nullable(),
		loggedInAs: t.string(200).nullable(),
		loggedInByUserId: t
			.uuid()
			.foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "SET NULL",
			})
			.nullable(),
		syncingSince: t.timestamp().nullable(),
		lastSyncAt: t.timestamp().nullable(),
		lastSync: t.json().nullable(),
		syncedThrough: t.date().nullable(),
		disconnectedAt: t.timestamp().nullable(),
		createdAt: t.timestamp().default(t.sql`clock_timestamp()`),
		updatedAt: t.timestamp().default(t.sql`clock_timestamp()`),
	}));
});
