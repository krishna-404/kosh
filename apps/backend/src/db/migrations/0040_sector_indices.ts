import { change } from "../db_script";

// A superadmin's choice of a share's sector, which wins over the broker's
// (kept apart, so clearing it brings the broker's back), and what each sector
// is compared with: an index fund or ETF tracking its NSE index. Kosh fills
// a sector's row from its defaults at the market sync, by AMFI's list.

change(async (db) => {
	await db.changeTable("instruments", (t) => ({
		sectorChosen: t.add(t.string(120).nullable()),
		sectorChosenByUserId: t.add(
			t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
		),
		sectorChosenAt: t.add(t.timestamp().nullable()),
	}));

	await db.createTable("sector_indices", (t) => ({
		sector: t.string(120).primaryKey(),
		instrumentId: t
			.string(26)
			.foreignKey("instruments", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			})
			.nullable(),
		indexName: t.string(80).nullable(),
		setByUserId: t
			.uuid()
			.foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "SET NULL",
			})
			.nullable(),
		...t.timestamps(),
	}));
});
