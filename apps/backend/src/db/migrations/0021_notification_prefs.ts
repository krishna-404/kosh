import { change } from "../db_script";

// The person's notification choices per kind and channel (ported from
// MyPropInfo): absent means the quiet default
// (`zod-schemas/notifications/notifications.ts`).
change(async (db) => {
	await db.changeTable("users", (t) => ({
		notificationPrefs: t.add(t.json().nullable()),
	}));
});
