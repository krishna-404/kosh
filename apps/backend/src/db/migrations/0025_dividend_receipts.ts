import { change } from "../db_script";

// Dividends: what the announcement says is what counts; what reached the
// bank is the person's record, kept beside it to follow up any difference.
//
//  amount           announcement × shares held going into the ex-date. Counted
//                   in returns on the ex-date, always — never what a person typed.
//  received_on      the day it reached the bank, as the person recorded it (null: not recorded).
//  received_amount  what reached the bank (after any tax deducted at source).
//  bank_reference   the bank's transaction id, to trace it.
//  state            open (nothing recorded) | received | missing (the person says
//                   it has not come: follow it up). All three are counted.

change(async (db) => {
	await db.changeTable("dividends", (t) => ({
		receivedOn: t.change(t.date(), t.date().nullable()),
		receivedAmount: t.add(t.decimal(20, 2).nullable()),
		bankReference: t.add(t.text().nullable()),
	}));
});

change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(`
		UPDATE "dividends" SET
			"received_amount" = CASE WHEN "state" = 'confirmed' THEN "amount" END,
			"received_on" = CASE WHEN "state" = 'confirmed' THEN "received_on" END,
			"amount" = CASE WHEN "source" = 'feed' THEN round("quantity" * "amount_per_share", 2) ELSE "amount" END,
			"state" = CASE "state"
				WHEN 'expected' THEN 'open'
				WHEN 'confirmed' THEN 'received'
				WHEN 'not_received' THEN 'missing'
				ELSE "state"
			END`);
});
