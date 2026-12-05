import { change } from "../db_script";

// Small key/value state the server keeps for itself, such as which Novu
// workflow code was last synced (`novu.sync`, see novu/sync_state.ts).
change(async (db) => {
	await db.createTable("settings", (t) => ({
		key: t.string(120).primaryKey(),
		value: t.json(),
		updatedByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		updatedAt: t.timestamp().default(t.sql`clock_timestamp()`),
	}));
});
