import { z } from "zod";

// Something a person owns that no broker reports: a bond, a gold bond, a
// fixed deposit, a property. Kosh keeps what they enter — money put in, money
// taken out, and what it is worth on a day — and works out its return from
// those, like any account's.

export const ASSET_KINDS = ["bond", "gold_bond", "fixed_deposit", "property", "other"] as const;
export const assetKindZod = z.enum(ASSET_KINDS);
export type AssetKind = z.infer<typeof assetKindZod>;

/**
 * `in`: money put into it. `out`: part of it taken out (sold, withdrawn,
 * matured) — its value falls by as much. `income`: interest, a coupon or rent
 * paid out to the person — its value stays. `value`: what it was worth that day.
 */
export const ASSET_ENTRY_KINDS = ["in", "out", "income", "value"] as const;
export const assetEntryKindZod = z.enum(ASSET_ENTRY_KINDS);
export type AssetEntryKind = z.infer<typeof assetEntryKindZod>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Rupees, up to two decimals; a value can be 0 (sold, matured). */
const rupees = z.number().nonnegative().max(1e13).multipleOf(0.01);

export const assetEntryAddZod = z
	.object({
		accountId: z.string(),
		kind: assetEntryKindZod,
		date: isoDate,
		amount: rupees,
		note: z.string().trim().max(200).optional(),
	})
	.refine((e) => e.kind === "value" || e.amount > 0, {
		message: "Money in, out or paid must be more than 0",
		path: ["amount"],
	});
export type AssetEntryAdd = z.infer<typeof assetEntryAddZod>;

export const assetEntryZod = z.object({
	id: z.string(),
	kind: assetEntryKindZod,
	date: z.string(),
	amount: z.string(),
	note: z.string().nullable(),
	byName: z.string().nullable(),
	createdAt: z.number(),
});
export type AssetEntry = z.infer<typeof assetEntryZod>;

export const assetEntriesZod = z.object({
	kind: assetKindZod,
	entries: z.array(assetEntryZod),
	/** The newest value entered; null before the first. */
	valuedOn: z.string().nullable(),
});
export type AssetEntries = z.infer<typeof assetEntriesZod>;
