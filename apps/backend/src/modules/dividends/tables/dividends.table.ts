import { BaseTable } from "@backend/db/base_table";
import { getRequestContext } from "@backend/lib/request-context";

/**
 * Money a share paid its holder, per account.
 *
 * `amount` is the announcement × the shares held going into the ex-date: it
 * is what returns count, on the ex-date, whatever arrived. In India a
 * dividend goes to the holder's bank, so no broker statement shows it; what
 * reached the bank (`receivedOn`, `receivedAmount`, `bankReference`) is the
 * person's own record, kept beside it so a difference can be followed up.
 * `state`: `open` (nothing recorded), `received`, `missing` (not come yet).
 * Rows a person entered (`source: user`) are records only, never counted.
 * `capitalAmount` is the part of a trust's distribution that returns the
 * unitholder's capital: paid out like the rest, but it lowers what the units
 * cost rather than counting as income.
 * Nothing is deleted: a row that stops applying is marked not live, and
 * comes back with its record if it applies again.
 */
export class DividendTable extends BaseTable {
	readonly table = "dividends";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			accountId: t.ulid().foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			instrumentId: t.ulid().foreignKey("instruments", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			corporateActionId: t
				.ulid()
				.foreignKey("corporate_actions", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			exDate: t.date(),
			receivedOn: t.date().nullable(),
			quantity: t.quantity8(),
			amountPerShare: t.decimal(20, 6),
			amount: t.decimal(20, 2),
			/** The part of `amount` that is capital coming back (a REIT's or InvIT's repayment): not income. */
			// raw-sql: a column default the database applies, written into the table by the migrations.
			capitalAmount: t.decimal(20, 2).default(t.sql`0`),
			receivedAmount: t.decimal(20, 2).nullable(),
			bankReference: t.text().nullable(),
			state: t.string(14),
			source: t.string(8),
			decidedByUserId: t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			isLive: t.boolean().default(true),

			...t.timestampsAsNumbers(),
		}),
		(t) => [t.index(["accountId", "isLive"]), t.index(["instrumentId"])],
	);

	scopes = this.setScopes({
		default: (q) => {
			const ctx = getRequestContext();
			return ctx ? q.where({ accountId: { in: [...ctx.accountIds] } }) : q;
		},
	});
}
