import { z } from "zod";
import { dateRangeZod, PERIODS, returnsZod, scopeZod } from "./money.zod.js";

/**
 * How things moved over each period the header offers (the latest market day,
 * the last week, month, three months, year, three and five years, and since
 * the start), and over the days picked by hand when there are some: for the
 * selection as a whole and for each script held now, against the person's
 * main baseline over the same days. Each is measured from the close of the
 * last market day before it to the latest one.
 * Amounts are decimal strings in rupees; a move is a fraction (0.012 = 1.2%),
 * null when a price it needs is missing.
 *
 * - The selection: its time-weighted return over the days, so money put in or
 *   taken out is not counted as a gain; `change` is the gain in rupees.
 * - A script: its own price move (through any split or bonus in between),
 *   which is what says whether the share itself is strong or weak; `change`
 *   is what that move did to the shares held now.
 */

/** Every period, and `range` for days picked by hand. */
export const MOVE_PERIODS = [...PERIODS, "range"] as const;
export const movePeriodZod = z.enum(MOVE_PERIODS);
export type MovePeriod = z.infer<typeof movePeriodZod>;

export const movesInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	range: dateRangeZod.nullable().default(null),
});

export const scriptMoveZod = z.object({
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	/** Held now, at the latest price. */
	value: z.string(),
	move: z.number().nullable(),
	/** `move` less the baseline's move over the same days: below zero is behind. */
	versus: z.number().nullable(),
	/**
	 * The close the move is from, when the script's prices start after the
	 * period does (both it and the baseline are then measured from this day);
	 * null when it is the period's own.
	 */
	since: z.string().nullable(),
	/** What the move did to the shares held now. */
	change: z.string().nullable(),
	/** The sector it is in (a superadmin's choice, else its holdings statement's); null when none is known. */
	sector: z.string().nullable(),
});
export type ScriptMove = z.infer<typeof scriptMoveZod>;

const periodMovesZod = z.object({
	period: movePeriodZod,
	/** The close compared with: the last market day before the period. */
	from: z.string(),
	/** The latest market day. */
	to: z.string(),
	portfolio: z.object({
		/** The gain over the days, money put in or taken out left aside. */
		change: z.string(),
		move: z.number().nullable(),
		versus: z.number().nullable(),
	}),
	baseline: z.number().nullable(),
	/** Weakest against the baseline first; those with no move at the end. */
	scripts: z.array(scriptMoveZod),
	/**
	 * The scripts added up by sector, as `money.sectors` adds them (each
	 * script's move weighted by its value at the start); the shares with no
	 * sector under `sector: null`. In no order.
	 */
	sectors: z.array(
		z.object({
			sector: z.string().nullable(),
			value: z.string(),
			move: z.number().nullable(),
			versus: z.number().nullable(),
		}),
	),
	ahead: z.number().int(),
	behind: z.number().int(),
});
export type PeriodMoves = z.infer<typeof periodMovesZod>;

export const movesZod = z.object({
	scope: returnsZod.shape.scope,
	baseline: z.object({ slug: z.string(), name: z.string() }).nullable(),
	periods: z.array(periodMovesZod),
	empty: z.boolean(),
});
export type Moves = z.infer<typeof movesZod>;
