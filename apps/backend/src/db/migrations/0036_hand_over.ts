import { change } from "../db_script";

// Handing an account, or all of a holder's accounts, to someone else: the
// owner offers, the person it is for accepts or declines. On acceptance they
// become an owner and the giver's grant ends as `handed_over`.
change(async (db) => {
	await db.createTable(
		"handovers",
		(t) => ({
			id: t.string(26).primaryKey(),
			personId: t
				.string(26)
				.foreignKey("persons", "id", {
					onUpdate: "RESTRICT",
					onDelete: "CASCADE",
				})
				.nullable(),
			accountId: t
				.string(26)
				.foreignKey("broker_accounts", "id", {
					onUpdate: "RESTRICT",
					onDelete: "CASCADE",
				})
				.nullable(),
			fromUserId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			toUserId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			keepView: t.boolean().default(false),
			expiresAt: t.timestamp(),
			endedAt: t.timestamp().nullable(),
			endReason: t.string(12).nullable(),
			...t.timestamps(),
		}),
		(t) => [
			t.index(["toUserId", "endedAt"]),
			t.index(["fromUserId", "endedAt"]),
		],
	);
});

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		"ALTER TYPE grant_end_reason_enum ADD VALUE IF NOT EXISTS 'handed_over'",
	);
});
