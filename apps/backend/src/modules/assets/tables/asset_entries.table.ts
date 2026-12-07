import { BaseTable } from "@backend/db/base_table";
import { getRequestContext } from "@backend/lib/request-context";
import type { AssetEntryKind } from "@connected-repo/zod-schemas/kosh/assets.zod";

/**
 * What a person entered for something no broker reports (an account with an
 * `assetKind`): money put in, money taken out, or what it was worth that day.
 * Its series and return are worked out from these alone
 * (`assets.metrics.ts`). Removed with its account.
 */
export class AssetEntryTable extends BaseTable {
	readonly table = "asset_entries";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			accountId: t.ulid().foreignKey("broker_accounts", "id", {
				onUpdate: "RESTRICT",
				onDelete: "CASCADE",
			}),
			kind: t.string(8).narrowType((t) => t<AssetEntryKind>()),
			entryDate: t.date(),
			amount: t.moneyAmount(),
			note: t.string(200).nullable(),
			createdByUserId: t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			...t.timestampsAsNumbers(),
		}),
		(t) => [t.index(["accountId", "entryDate"])],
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
