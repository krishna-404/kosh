import { change } from "../db_script";

// Whose the cash is in an account that trades shares and F&O (ADR-040).
// Null is Kosh's rule: F&O's while F&O is being traded, else the shares'.

change(async (db) => {
	await db.changeTable("broker_accounts", (t) => ({
		cashFor: t.add(t.string(10).nullable()),
	}));
});
