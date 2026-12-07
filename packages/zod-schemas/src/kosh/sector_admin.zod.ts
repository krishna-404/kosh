import { z } from "zod";

/**
 * Kosh's team's desk for sectors (`/superadmin/sectors`, superadmins only):
 * which index or fund each sector is compared with, and a share's sector set
 * by hand. A choice made here wins over the broker's sector and over Kosh's
 * defaults; every figure follows it on its next read.
 */

const sectorNameZod = z.string().trim().min(1).max(120);

/** What a sector is compared with. */
export const sectorIndexZod = z.object({
	instrumentId: z.string(),
	/** The index it stands for ("NIFTY IT"), or the fund's own name when it stands for none. */
	name: z.string(),
	/** The fund or ETF it is priced through, when `name` is the index. */
	through: z.string().nullable(),
	/** Prices held up to this day; null while none are in yet. */
	pricedThrough: z.string().nullable(),
});
export type SectorIndex = z.infer<typeof sectorIndexZod>;

export const sectorRowZod = z.object({
	sector: z.string(),
	index: sectorIndexZod.nullable(),
	/** Kosh's default, a superadmin's choice, or cleared by one (no comparison). */
	source: z.enum(["default", "chosen", "cleared", "none"]),
	setBy: z.string().nullable(),
	setAt: z.number().nullable(),
	/** Shares in it that anyone has traded. */
	shares: z.number().int(),
});

export const sectorListZod = z.object({ sectors: z.array(sectorRowZod) });
export type SectorList = z.infer<typeof sectorListZod>;

/** Something a sector can be compared with: an instrument Kosh prices, or a fund from AMFI's list. */
export const indexPickZod = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("instrument"), id: z.string().min(1).max(40) }),
	z.object({ kind: z.literal("fund"), code: z.string().regex(/^\d{1,10}$/) }),
]);

export const indexChoiceZod = z.object({ pick: indexPickZod, name: z.string() });
export type IndexChoice = z.infer<typeof indexChoiceZod>;

export const setSectorIndexInputZod = z.object({
	sector: sectorNameZod,
	/** Null: no comparison for this sector. */
	pick: indexPickZod.nullable(),
});

export const searchTextZod = z.object({ text: z.string().trim().min(2).max(60) });

export const sectorShareZod = z.object({
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	isin: z.string().nullable(),
	/** The broker's sector, from a holdings statement. */
	brokerSector: z.string().nullable(),
	/** A superadmin's choice, which wins. */
	chosenSector: z.string().nullable(),
});
export type SectorShare = z.infer<typeof sectorShareZod>;

export const setShareSectorInputZod = z.object({
	instrumentId: z.string().min(1).max(40),
	/** Null: use the broker's sector again. */
	sector: sectorNameZod.nullable(),
});
