import { z } from "zod";
import { moneyInputZod, returnsZod } from "./money.zod.js";
import { movePeriodZod, scriptMoveZod } from "./moves.zod.js";
import { sectorIndexZod } from "./sector_admin.zod.js";

/**
 * What is held now, by sector, against the person's main baseline over the
 * header's period (or the days picked). A sector is the one a superadmin
 * chose for a share, else the one a broker's holdings statement files it
 * under, as the broker writes it; a share with neither is in `unknown`. A
 * sector is also compared with its own index, where Kosh has a fund
 * tracking it (`index`).
 *
 * A sector's move is what the shares held in it now did over the days, put
 * together: their value now against their value at the period's start, at
 * today's share counts (each script's own price move, through any split or
 * bonus, weighted by what it was worth at the start). Buying and selling in
 * between is not counted as a gain or a loss. `versus` is that move less the
 * baseline's over the same days: below zero is behind.
 * Amounts are decimal strings in rupees; moves and shares are fractions.
 */

export const sectorsInputZod = moneyInputZod;

const sectorScriptZod = scriptMoveZod.extend({
	/** Its move less its sector's index's over the same days: below zero is behind. */
	versusIndex: z.number().nullable(),
});
export type SectorScript = z.infer<typeof sectorScriptZod>;

const sectorZod = z.object({
	/** As the broker writes it ("IT", "FMCG"); null for the shares with no sector known. */
	sector: z.string().nullable(),
	/** Held now, at the latest prices. */
	value: z.string(),
	/** Of the value of every script listed: 0.25 is a quarter. */
	share: z.number(),
	/** Null when none of its scripts has a move over the days. */
	move: z.number().nullable(),
	versus: z.number().nullable(),
	/** What the move did to the shares held now. */
	change: z.string().nullable(),
	/**
	 * What the sector is compared with besides the main baseline: a fund
	 * tracking its NSE index; null when it has none (then only the baseline).
	 */
	index: sectorIndexZod
		.extend({
			/** The index fund's move over the same days. */
			move: z.number().nullable(),
			/** The sector's move less the index's: below zero is behind. */
			versus: z.number().nullable(),
		})
		.nullable(),
	/** Its scripts, weakest against the baseline first. */
	scripts: z.array(sectorScriptZod),
	ahead: z.number().int(),
	behind: z.number().int(),
});
export type Sector = z.infer<typeof sectorZod>;

export const sectorsZod = z.object({
	scope: returnsZod.shape.scope,
	baseline: z.object({ slug: z.string(), name: z.string() }).nullable(),
	period: movePeriodZod,
	/** The close compared with, and the latest market day; null without the baseline's prices. */
	from: z.string().nullable(),
	to: z.string().nullable(),
	/** The baseline's own move over the same days. */
	baselineMove: z.number().nullable(),
	/** What every script listed is worth now. */
	total: z.string(),
	/** Weakest against the baseline first; those with no move at the end. */
	sectors: z.array(sectorZod),
	/** The scripts no holdings statement has named a sector for; null when there are none. */
	unknown: sectorZod.nullable(),
	empty: z.boolean(),
});
export type Sectors = z.infer<typeof sectorsZod>;
