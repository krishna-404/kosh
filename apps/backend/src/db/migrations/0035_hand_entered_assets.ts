import { change } from "../db_script";

// Things a person owns that no broker reports (a bond, a gold bond, a fixed
// deposit, a property): an account with an asset kind, and what they enter
// for it — money in, money out, and its value on a day.
change(async (db) => {
	await db.changeTable("broker_accounts", (t) => ({
		assetKind: t.add(t.string(20).nullable()),
	}));
	await db.createTable(
		"asset_entries",
		(t) => ({
			id: t.string(26).primaryKey(),
			accountId: t.string(26).foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "CASCADE",
			}),
			kind: t.string(8),
			entryDate: t.date(),
			amount: t.decimal(20, 2),
			note: t.string(200).nullable(),
			createdByUserId: t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			...t.timestamps(),
		}),
		(t) => [t.index(["accountId", "entryDate"])],
	);
});
