import { BaseTable } from "@backend/db/base_table";
import { getRequestContext } from "@backend/lib/request-context";

/**
 * Layer 1: shares a broker credited without a trade — a bonus, a split, a
 * merger's new shares, an allotment — verbatim. Never a purchase and never a
 * position: evidence for the corporate-actions check (a credit that matches
 * an announced factor confirms it; one nothing explains goes to a superadmin).
 */
export class RawShareCreditTable extends BaseTable {
	readonly table = "raw_share_credits";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			batchId: t.ulid().foreignKey("import_batches", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			accountId: t.ulid().foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			creditDate: t.date(),
			isin: t.string(12).nullable(),
			brokerSymbol: t.text(),
			/** The broker's own number for the share (`dhan:NSE_EQ:16675`), which outlives an ISIN change. */
			brokerSecurityId: t.text().nullable(),
			exchange: t.string(8).nullable(),
			quantity: t.quantity8(),
			/** The broker's own key for the row, so a second read does not add it twice. */
			brokerRef: t.text(),
			rawRow: t.json<Record<string, unknown>>(),
			isLive: t.boolean().default(true),

			...t.timestampsAsNumbers(),
		}),
		(t) => [t.index(["accountId", "isLive"]), t.index(["isin", "creditDate"])],
	);

	// Default access scope: only rows of accounts the caller can see.
	scopes = this.setScopes({
		default: (q) => {
			const ctx = getRequestContext();
			return ctx ? q.where({ accountId: { in: [...ctx.accountIds] } }) : q;
		},
	});
}
