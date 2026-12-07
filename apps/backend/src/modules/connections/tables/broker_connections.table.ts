import { BaseTable } from "@backend/db/base_table";
import { getRequestContext } from "@backend/lib/request-context";
import type {
	SyncProgress,
	SyncResult,
} from "@connected-repo/zod-schemas/kosh/connections.zod";

/**
 * An account's link to its broker's API, for any connectable broker
 * (`brokers/registry.connections.ts`). One row per account; a person or a
 * login can have any number of accounts, so any number of connections.
 *
 * The holder's API key, secret and the day's access token are stored sealed
 * (lib/secret_box.ts) and never leave the server. Disconnecting blanks them;
 * the row stays so the account's sync history is kept.
 */
export class BrokerConnectionTable extends BaseTable {
	readonly table = "broker_connections";

	columns = this.setColumns((t) => ({
		id: t.ulidWithDefault().primaryKey(),
		accountId: t
			.ulid()
			.foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			})
			.unique(),
		broker: t.brokerEnum(),
		/** The broker's id for the account holder (e.g. Dhan's client id). */
		clientId: t.string(40).nullable(),
		apiKeySealed: t.text().nullable(),
		apiSecretSealed: t.text().nullable(),
		apiKeyEnding: t.string(8).nullable(),
		appSavedAt: t.timestampNumber().nullable(),
		appSavedByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		/** A login in progress: Dhan's consent id, and who started it when. */
		consentId: t.string(120).nullable(),
		consentStartedAt: t.timestampNumber().nullable(),
		consentByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		accessTokenSealed: t.text().nullable(),
		tokenExpiresAt: t.timestampNumber().nullable(),
		loggedInAs: t.string(200).nullable(),
		/** Whose login the token is: scheduled syncs act as them. */
		loggedInByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		/** Set while a sync runs, so two never overlap. */
		syncingSince: t.timestampNumber().nullable(),
		lastSyncAt: t.timestampNumber().nullable(),
		lastSync: t.json<SyncResult>().nullable(),
		/** What a running sync is doing right now; null when none is running. */
		syncProgress: t.json<SyncProgress>().nullable(),
		/** Everything up to this day has been read. */
		syncedThrough: t.date().nullable(),
		/** When the owners were told this login ran out; a new login clears it, so once per login. */
		loginEndToldAt: t.timestampNumber().nullable(),
		disconnectedAt: t.timestampNumber().nullable(),

		...t.timestampsAsNumbers(),
	}));

	scopes = this.setScopes({
		default: (q) => {
			const ctx = getRequestContext();
			return ctx ? q.where({ accountId: { in: [...ctx.accountIds] } }) : q;
		},
	});
}
