import { change } from "../db_script";

// How each person looks at their money everywhere (users/view.zod): the
// period, what it is compared with (the first is the main baseline) and which
// kinds count. Null is the default view; `baseline` stays as the main one for
// a person who has not set a view yet.

change(async (db) => {
	await db.changeTable("users", (t) => ({
		view: t.add(t.json().nullable()),
	}));
});
