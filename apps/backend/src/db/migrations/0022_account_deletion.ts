import { change } from "../db_script";

// Deleting a login (ported from MyPropInfo's grace period): when it was
// asked for, when it was carried out, and why the person's grants ended.
change(async (db) => {
	await db.changeTable("users", (t) => ({
		deletionRequestedAt: t.add(t.timestamp().nullable()),
		deletedAt: t.add(t.timestamp().nullable()),
	}));
});

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		"ALTER TYPE grant_end_reason_enum ADD VALUE IF NOT EXISTS 'account_deleted'",
	);
});
