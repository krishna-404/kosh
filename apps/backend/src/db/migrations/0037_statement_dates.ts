import { change } from "../db_script";

// The dates a statement says it was downloaded for — the title a broker
// writes above its table ("Ledger for Equity from 2020-04-01 to
// 2021-03-31"). A year with nothing in it has no lines, so only this proves
// it was covered. Null for a file that states none (a CSV).

change(async (db) => {
	await db.changeTable("import_batches", (t) => ({
		coversFrom: t.add(t.date().nullable()),
		coversTo: t.add(t.date().nullable()),
	}));
});
