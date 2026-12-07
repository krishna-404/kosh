import { change } from "../db_script";

// The sector a broker's holdings statement files a share under (Zerodha's
// Sector column), as the broker writes it: how the Sectors page groups what
// is held. Null until a statement names one. Filled from the statements
// already in once, at server start (`fillSectors`).

change(async (db) => {
	await db.changeTable("instruments", (t) => ({
		sector: t.add(t.string(120).nullable()),
	}));
});
