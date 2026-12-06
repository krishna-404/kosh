import { BaseTable } from "@backend/db/base_table";
import type { DistributionPart } from "@connected-repo/corporate-actions/distribution";
import type { Confirmation } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";

/**
 * What happened to a share on a day: a split, a bonus, a dividend, a merger.
 *
 * Decided centrally and the same for every account that held the share:
 * only `state: "applies"` changes holdings, and only a superadmin moves a
 * row out of `review`. An action applies on its own only when two
 * independent sources agree (`confirmations`; see
 * `services/verify.corporate_actions.service.ts`).
 *
 * `source`: `nse` (the exchange's feed), `evidence` (a broker's share credit
 * Kosh could not explain), `superadmin` (entered by one), `user` (recorded by
 * a person for one account before actions were central; reviewed like any
 * other). `accountId` is the account a non-exchange row came from — a hint
 * for the reviewer, never a limit on whom it applies to once it applies.
 *
 * `quantityFactor` is how many shares one share becomes (2 for a 1:1 bonus,
 * 10 for a ₹10 → ₹1 split; for a merger or demerger, shares of the
 * counterpart per share held).
 */
export class CorporateActionTable extends BaseTable {
	readonly table = "corporate_actions";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			instrumentId: t.ulid().foreignKey("instruments", "id", {
				onUpdate: "RESTRICT",
				onDelete: "CASCADE",
			}),
			/** `bonus`, `split`, `dividend`, `rights`, `buyback`, `demerger`, `merger`… */
			actionType: t.string(20),
			exDate: t.date(),
			recordDate: t.date().nullable(),
			quantityFactor: t.decimal(24, 12).nullable(),
			amountPerShare: t.decimal(20, 6).nullable(),
			/** A REIT's or InvIT's distribution: what each unit's payment is made of, when announced and adding up. */
			amountParts: t.json<DistributionPart[]>().nullable(),
			/** The exchange's own words. */
			rawText: t.text(),
			confidence: t.string(8),
			source: t.string(12),
			accountId: t
				.ulid()
				.foreignKey("broker_accounts", "id", {
					onUpdate: "RESTRICT",
					onDelete: "CASCADE",
				})
				.nullable(),
			createdByUserId: t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			/** `applies` | `review` | `rejected` | `info` (recorded, changes nothing: rights, buybacks). */
			state: t.string(12).default("review"),
			/** Why it waits, in words for the reviewer. */
			stateReason: t.text().nullable(),
			// raw-sql: a column default the database applies, written into the table by the migrations.
			confirmations: t.json<Confirmation[]>().default(t.sql`'[]'::json`),
			/** Merger: the company the holding becomes. Demerger: the company spun off. */
			counterpartInstrumentId: t
				.ulid()
				.foreignKey("instruments", "id", {
					onUpdate: "RESTRICT",
					onDelete: "RESTRICT",
				})
				.nullable(),
			/** Demerger: the share of cost that moves to the counterpart (0–1). Merger: 1. */
			costFraction: t.decimal(14, 12).nullable(),
			reviewedByUserId: t
				.uuid()
				.foreignKey("users", "id", {
					onUpdate: "RESTRICT",
					onDelete: "SET NULL",
				})
				.nullable(),
			reviewedAt: t.timestampNumber().nullable(),
			reviewNote: t.text().nullable(),

			...t.timestampsAsNumbers(),
		}),
		(t) => [t.index(["instrumentId", "exDate"]), t.index(["state"])],
	);
}
