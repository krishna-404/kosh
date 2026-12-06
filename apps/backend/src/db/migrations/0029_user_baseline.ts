import { change } from "../db_script";

// What each person compares their money with first: the slug of one of the
// benchmark instruments (`nifty50`, `gold`). Null is the default, NIFTY 50.
// Every "ahead of / behind" in the app is against this one.

change(async (db) => {
	await db.changeTable("users", (t) => ({
		baseline: t.add(t.string(40).nullable()),
	}));
});
