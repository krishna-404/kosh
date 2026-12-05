import { change } from "../db_script";

// What a running sync is doing right now (which part, which window, how many
// so far), so the screen can show it while the sync runs. Cleared when it ends.
change(async (db) => {
	await db.changeTable("broker_connections", (t) => ({
		syncProgress: t.add(t.json().nullable()),
	}));
});
