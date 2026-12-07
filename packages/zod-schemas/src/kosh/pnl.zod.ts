import { z } from "zod";
import { figuresWindowZod, holdingsZod, moneyInputZod, returnsZod } from "./money.zod.js";

/**
 * Profit and loss over the header's window: what the money made or lost,
 * and where — split three ways for each script, then by sector.
 *
 * A script's gain over the window is Holdings' (`gain`: its value at the end,
 * plus what it sold for and paid out, less its value at the start and what was
 * bought). It is split into:
 * - `realised`: each sale inside the window less what its shares cost, oldest
 *   shares first; a share held when the window starts costs its value then.
 * - `dividends`: the income it paid inside the window (a trust's capital paid
 *   back is not income).
 * - `unrealised`: the rest — what the shares still held gained or lost in value.
 * The three add up to the script's gain exactly.
 *
 * `made` is what the Overview's "How the money moved" calls made or lost over
 * the same window; the parts add up to it exactly, `other` being whatever
 * cash moved that no part names. Amounts are decimal strings in rupees: + made,
 * − lost (`charges` is what was paid, positive).
 */

export const pnlInputZod = moneyInputZod;

const splitZod = z.object({
	/** realised + unrealised + dividends. */
	made: z.string(),
	realised: z.string(),
	unrealised: z.string(),
	dividends: z.string(),
});

const pnlScriptZod = splitZod.extend({
	/** A share's or fund's id; `asset:<accountId>` for something entered by hand. */
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	/** The sector that counts for it (`sectorOf`); null when none is known or for something entered by hand. */
	sector: z.string().nullable(),
	/** Something entered by hand: its page is this account's. */
	assetAccountId: z.string().nullable(),
	/** Brokerage, taxes and DP charges on it in the window, positive. Not in `made`: the page's charges line has them. */
	charges: z.string(),
	/** Some of it is still held today. */
	held: z.boolean(),
	/** False when more was sold than the statements show bought: that sale's cost is not known, so it counts as all gain. */
	costKnown: z.boolean(),
});
export type PnlScript = z.infer<typeof pnlScriptZod>;

const pnlSectorZod = splitZod.extend({
	/** As the broker writes it; null for the shares with no sector known. */
	sector: z.string().nullable(),
	scripts: z.number().int(),
});
export type PnlSector = z.infer<typeof pnlSectorZod>;

export const pnlZod = z.object({
	scope: returnsZod.shape.scope,
	window: figuresWindowZod,
	/** What the money made (+) or lost (−) in the window: the Overview's "made". */
	made: z.string(),
	parts: z.object({
		/** From sales inside the window. */
		realised: z.string(),
		/** On what is still held: the change in its value. */
		unrealised: z.string(),
		dividends: z.string(),
		/** Interest the broker paid (+) or charged (−). */
		interest: z.string(),
		/** Charges taken from the money in the window, positive: subtracted. */
		charges: z.string(),
		/** F&O's result, only when the header counts it in the return; null otherwise. */
		fno: z.string().nullable(),
		/** Cash that moved in the window that no part above names: made − the parts. */
		other: z.string(),
	}),
	/**
	 * Charges on the accounts that are not taken from this money: with one kind
	 * only (equity or commodity), the holdings are counted without the cash
	 * that paid them. Null when there are none such.
	 */
	chargesApart: z.string().nullable(),
	/** Biggest loss first; "no sector known" last. Scripts entered by hand are not in a sector. */
	sectors: z.array(pnlSectorZod),
	/** Every script that made or lost something in the window, sold ones too: biggest loss first. */
	scripts: z.array(pnlScriptZod),
	flags: holdingsZod.shape.flags,
});
export type Pnl = z.infer<typeof pnlZod>;
