import { BaseTable } from "@backend/db/base_table";

/** Small key/value state the server keeps for itself (e.g. `novu.sync`). */
export class SettingTable extends BaseTable {
	readonly table = "settings";

	columns = this.setColumns((t) => ({
		key: t.string(120).primaryKey(),
		value: t.json<unknown>(),
		updatedByUserId: t
			.uuid()
			.foreignKey("users", "id", { onUpdate: "RESTRICT", onDelete: "SET NULL" })
			.nullable(),
		updatedAt: t.timestamps().updatedAt.asNumber(),
	}));
}
