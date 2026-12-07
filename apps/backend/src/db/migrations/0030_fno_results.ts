import { change } from "../db_script";

// F&O, kept apart from shares.
//
//  cash_flow_classification_enum  + fno: an F&O day's net in the ledger
//                                 ("Net obligation for Equity F&O"), and
//                                 what Zerodha charges for squaring off.
//  import_batch_kind_enum         + tax_pnl: Console's Tax P&L.
//  raw_fno_results                what F&O did in a year, per contract and
//                                 per kind of charge, read from a Tax P&L.
//                                 The ledger has the money; this says what
//                                 made it up.
//
// Lines already in that were left as questions stay questions: answering one
// "F&O" (now an answer) puts it right.

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		`ALTER TYPE "cash_flow_classification_enum" ADD VALUE IF NOT EXISTS 'fno'`,
	);
	await db.adapter.query(
		`ALTER TYPE "import_batch_kind_enum" ADD VALUE IF NOT EXISTS 'tax_pnl'`,
	);
});

change(async (db) => {
	await db.createTable(
		"raw_fno_results",
		(t) => ({
			id: t.string(26).primaryKey(),
			batchId: t.string(26).foreignKey("import_batches", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			accountId: t.string(26).foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			/** The period the report covers: a financial year, or the part of one so far. */
			periodFrom: t.date(),
			periodTo: t.date(),
			/** `option`, `future` or `charge`. */
			section: t.string(8),
			/** The contract, or for a charge its kind. */
			symbol: t.text(),
			underlying: t.text().nullable(),
			quantity: t.decimal(20, 8).nullable(),
			buyValue: t.decimal(20, 4).nullable(),
			sellValue: t.decimal(20, 4).nullable(),
			/** A contract's realised profit (− a loss); a charge's cost (+). */
			amount: t.decimal(20, 4),
			isLive: t.boolean().default(true),
			createdAt: t.timestamps().createdAt,
			updatedAt: t.timestamps().updatedAt,
		}),
		(t) => [
			t.index(["accountId", "isLive", "periodFrom"]),
			t.index(["batchId"]),
		],
	);
});
