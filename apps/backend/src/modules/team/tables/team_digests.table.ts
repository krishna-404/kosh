import { BaseTable } from "@backend/db/base_table";

/** One row per day Kosh's team was sent its list of what waits on it. */
export class TeamDigestsTable extends BaseTable {
	readonly table = "team_digests";

	columns = this.setColumns((t) => ({
		day: t.date().primaryKey(),
		items: t.integer(),

		...t.timestampsAsNumbers(),
	}));
}
