import { z } from "zod";
import { returnsZod, scopeZod } from "./money.zod.js";

/**
 * How things moved lately: the latest market day, this week, this month,
 * this quarter and this year (each to date), for the selection as a whole and
 * for each script held now, against the person's baseline over the same days.
 * Amounts are decimal strings in rupees; a move is a fraction (0.012 = 1.2%),
 * null when a price it needs is missing.
 *
 * - The selection: its time-weighted return over the days, so money put in or
 *   taken out is not counted as a gain; `change` is the gain in rupees.
 * - A script: its own price move (through any split or bonus in between),
 *   which is what says whether the share itself is strong or weak; `change`
 *   is what that move did to the shares held now.
 */

export const MOVE_PERIODS = ["day", "week", "month", "quarter", "year"] as const;
export const movePeriodZod = z.enum(MOVE_PERIODS);
export type MovePeriod = z.infer<typeof movePeriodZod>;

export const movesInputZod = z.object({ scope: scopeZod.default({ kind: "everything" }) });

const scriptMoveZod = z.object({
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	/** Held now, at the latest price. */
	value: z.string(),
	move: z.number().nullable(),
	/** `move` less the baseline's move over the same days: below zero is behind. */
	versus: z.number().nullable(),
	/** What the move did to the shares held now. */
	change: z.string().nullable(),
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
