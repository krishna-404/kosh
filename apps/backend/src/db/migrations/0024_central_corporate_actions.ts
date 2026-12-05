import { change } from "../db_script";

// Corporate actions decided centrally, each checked against two sources.
//
//  corporate_actions.state          applies | review | rejected | info. Only
//                                   `applies` changes anyone's holdings; it is
//                                   the same for every account that held the
//                                   share. Nobody but a superadmin decides.
//  corporate_actions.confirmations  the independent sources that agree with
//                                   it (the exchange's announcement, the price
//                                   file's jump on the ex-date, a broker's
//                                   share credit, a holdings statement, a
//                                   superadmin who read the filing).
//  counterpart / cost_fraction      a merger's or demerger's other company,
//                                   and the share of cost that moves to it.
//  raw_share_credits                shares a broker credited without a trade
//                                   (bonus, split, merger, allotment): kept
//                                   as evidence, never as purchases.
//  instrument_alias_kind_enum       + broker_security_id: a broker's own
//                                   number for a share, which survives a
//                                   change of ISIN.
//
// `corporate_action_applications` (per-account decisions) is no longer read
// or written; it stays one release for rollback (ADR-025).

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		`ALTER TYPE "instrument_alias_kind_enum" ADD VALUE IF NOT EXISTS 'broker_security_id'`,
	);
});

change(async (db) => {
	await db.changeTable("corporate_actions", (t) => ({
		// `superadmin` and `evidence` join `nse` and `user`.
		source: t.change(t.string(8), t.string(12)),
		state: t.add(t.string(12).default("review")),
		stateReason: t.add(t.text().nullable()),
		confirmations: t.add(t.json().default(t.sql`'[]'::json`)),
		counterpartInstrumentId: t.add(
			t
				.string(26)
				.foreignKey("instruments", "id", {
					onUpdate: "RESTRICT",
					onDelete: "RESTRICT",
				})
				.nullable(),
		),
		costFraction: t.add(t.decimal(14, 12).nullable()),
		reviewedByUserId: t.add(
			t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
		),
		reviewedAt: t.add(t.timestamp().nullable()),
		reviewNote: t.add(t.text().nullable()),
	}));

	await db.createTable(
		"raw_share_credits",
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
			creditDate: t.date(),
			isin: t.string(12).nullable(),
			brokerSymbol: t.text(),
			brokerSecurityId: t.text().nullable(),
			exchange: t.string(8).nullable(),
			quantity: t.decimal(20, 8),
			/** The broker's own key for the row, so a second read does not add it twice. */
			brokerRef: t.text(),
			rawRow: t.json(),
			isLive: t.boolean().default(true),
			createdAt: t.timestamps().createdAt,
			updatedAt: t.timestamps().updatedAt,
		}),
		(t) => [t.index(["accountId", "isLive"]), t.index(["isin", "creditDate"])],
	);
});

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		`CREATE INDEX "corporate_actions_state_idx" ON "corporate_actions" ("state")`,
	);
	await db.adapter.query(
		`CREATE UNIQUE INDEX "raw_share_credits_live_idx" ON "raw_share_credits" ("account_id", "broker_ref") WHERE "is_live"`,
	);
	// What was there before: dividends and announcements Kosh read cleanly
	// keep counting; everything that changes a share count is checked again
	// against two sources by the next market sync (`verify.corporate_actions`),
	// and an action a person recorded for one account waits for a superadmin.
	await db.adapter.query(`
		UPDATE "corporate_actions" SET
			"state" = CASE
				WHEN "action_type" = 'dividend' AND "confidence" = 'high' AND "source" = 'nse' THEN 'applies'
				WHEN "action_type" IN ('rights', 'buyback') THEN 'info'
				ELSE 'review'
			END,
			"state_reason" = CASE
				WHEN "source" = 'user' THEN 'Recorded by a person for one account'
				WHEN "action_type" IN ('split', 'bonus') AND "confidence" = 'high' THEN 'Waiting for a second source'
				WHEN "action_type" IN ('merger', 'demerger') THEN 'Needs the terms: the other company, the ratio and the cost split'
				ELSE NULL
			END,
			"confirmations" = CASE WHEN "source" = 'nse' THEN '[{"source":"nse_feed"}]'::json ELSE '[]'::json END`);
});
