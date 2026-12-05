import { BaseTable } from "@backend/db/base_table";

/**
 * One row per data source or scheduled job Kosh depends on (`nse_prices`,
 * `nse_corporate_actions`, `fund_prices`, `share_list`, `broker:Dhan`,
 * `job:<label>`…): whether its last try worked, and since when it has been
 * failing. System data: nobody's money.
 */
export class SourceHealthTable extends BaseTable {
	readonly table = "source_health";

	columns = this.setColumns((t) => ({
		source: t.string(80).primaryKey(),
		ok: t.boolean().default(true),
		failures: t.integer().default(0),
		lastError: t.text().nullable(),
		lastCheckedAt: t.timestampNumber(),
		lastOkAt: t.timestampNumber().nullable(),
		failingSince: t.timestampNumber().nullable(),
		alertedAt: t.timestampNumber().nullable(),

		...t.timestampsAsNumbers(),
	}));
}
