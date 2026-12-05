import { change } from "../db_script";

// A REIT's or InvIT's distribution is interest, dividend, other income and
// capital coming back. The capital is the unitholder's own money returned:
// it lowers what the units cost and is not income.
//
//  corporate_actions.amount_parts  what each unit's payment is made of, as
//                                  announced ([{ kind, amountPerUnit }]);
//                                  null when not announced or not adding up.
//  dividends.capital_amount        the part of `amount` that is capital coming
//                                  back (0 for a company's dividend).
//
// Trusts announce to five decimals of a rupee ("Rs 3.13984 Per Unit"), so
// amounts per share keep six.

change(async (db) => {
	await db.changeTable("corporate_actions", (t) => ({
		amountPerShare: t.change(
			t.decimal(20, 4).nullable(),
			t.decimal(20, 6).nullable(),
		),
		amountParts: t.add(t.json().nullable()),
	}));
	await db.changeTable("dividends", (t) => ({
		amountPerShare: t.change(t.decimal(20, 4), t.decimal(20, 6)),
		capitalAmount: t.add(t.decimal(20, 2).default(t.sql`0`)),
	}));
});
