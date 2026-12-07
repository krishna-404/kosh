import { change } from "../db_script";

// When the account's owners were last told that its broker login ran out, so
// each login that runs out is told about once.

change(async (db) => {
	await db.changeTable("broker_connections", (t) => ({
		loginEndToldAt: t.add(t.timestampNumber().nullable()),
	}));
});
