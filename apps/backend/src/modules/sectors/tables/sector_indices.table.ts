import { BaseTable } from "@backend/db/base_table";

/**
 * What each sector is compared with: an index fund or ETF tracking that
 * sector's NSE index (Kosh tracks no index feed; NIFTY 50 is priced through
 * an index fund the same way). One row per sector name, as Kosh has it.
 * Kosh fills a row from its defaults (`lib/sector_funds.sectors.ts`, no
 * `setByUserId`); a superadmin may change it, or clear it (`instrumentId`
 * null: no comparison, and the default is not put back). System data:
 * nobody's money.
 */
export class SectorIndexTable extends BaseTable {
	readonly table = "sector_indices";

	columns = this.setColumns((t) => ({
		sector: t.string(120).primaryKey(),
		instrumentId: t
			.ulid()
			.foreignKey("instruments", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			})
			.nullable(),
		/** The index it stands for ("NIFTY IT"); null when it is only the fund itself. */
		indexName: t.string(80).nullable(),
		/** Who chose it; null for Kosh's own default. */
		setByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),

		...t.timestampsAsNumbers(),
	}));
}
