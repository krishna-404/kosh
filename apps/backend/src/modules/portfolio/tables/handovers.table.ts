import { BaseTable } from "@backend/db/base_table";
import type { HandoverEnd } from "@connected-repo/zod-schemas/kosh/handover.zod";

/**
 * An owner's offer to hand an account, or all of a holder's accounts, to
 * someone who uses Kosh. Open while `endedAt` is null and `expiresAt` is
 * ahead; it ends accepted, declined, cancelled, replaced by a newer offer, or
 * void (the giver stopped being an owner first). Rows are never deleted.
 * No default scope: every read goes through `handover.portfolio.service.ts`.
 */
export class HandoverTable extends BaseTable {
	readonly table = "handovers";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			// Exactly one of personId / accountId, like access_grants.
			personId: t
				.ulid()
				.foreignKey("persons", "id", {
					onUpdate: "RESTRICT",
					onDelete: "CASCADE",
				})
				.nullable(),
			accountId: t
				.ulid()
				.foreignKey("broker_accounts", "id", {
					onUpdate: "RESTRICT",
					onDelete: "CASCADE",
				})
				.nullable(),
			fromUserId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			toUserId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "RESTRICT",
			}),
			/** The giver keeps View once it is accepted. */
			keepView: t.boolean().default(false),
			expiresAt: t.timestampNumber(),
			endedAt: t.timestampNumber().nullable(),
			endReason: t
				.string(12)
				.narrowType((t) => t<HandoverEnd>())
				.nullable(),
			...t.timestampsAsNumbers(),
		}),
		(t) => [
			t.index(["toUserId", "endedAt"]),
			t.index(["fromUserId", "endedAt"]),
		],
	);
}
