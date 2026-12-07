import { BaseTable } from "@backend/db/base_table";
import { getRequestContext } from "@backend/lib/request-context";

/**
 * Layer 1: what F&O did in a year, per contract and per kind of charge, as a
 * broker's tax report states it (Zerodha's Tax P&L). Never the money itself
 * — the ledger's F&O lines are (`cash_flows.classification = 'fno'`) — but
 * what made it up. A later report for the same year (the full year after
 * the first three quarters) is read instead of the earlier one; both stay.
 */
export class RawFnoResultTable extends BaseTable {
	readonly table = "raw_fno_results";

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
			periodFrom: t.date(),
			periodTo: t.date(),
			section: t
				.string(8)
				.narrowType((t) => t<"option" | "future" | "charge">()),
			symbol: t.text(),
			underlying: t.text().nullable(),
			quantity: t.quantity8().nullable(),
			buyValue: t.price4().nullable(),
			sellValue: t.price4().nullable(),
			amount: t.price4(),
			isLive: t.boolean().default(true),

			...t.timestampsAsNumbers(),
		}),
		(t) => [
			t.index(["accountId", "isLive", "periodFrom"]),
			t.index(["batchId"]),
		],
	);

	// Default access scope: only rows of accounts the caller can see.
	// Bypass with `.unscope('default')` only for code that has done its own check.
	scopes = this.setScopes({
		default: (q) => {
			const ctx = getRequestContext();
			return ctx ? q.where({ accountId: { in: [...ctx.accountIds] } }) : q;
		},
	});
}
