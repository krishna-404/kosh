import { z } from "zod";
import { figuresWindowZod, returnsZod, scopeZod, spanInputZod } from "./money.zod.js";

/**
 * What selling did: each sale's profit or loss, and its shares while held
 * against the same money in the person's baseline. Amounts are decimal
 * strings in rupees; a figure is null when a price it needs is missing.
 *
 * - While held: the shares a sale took (the oldest first), from the days
 *   they were bought to the day they were sold, against the same money in
 *   the person's baseline — the same rupees in on the same buy days, the
 *   same dividends out, the rest out on the sale day.
 */

export const soldInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	...spanInputZod.shape,
});

export const soldHeldZod = z.object({
	/** What was paid for the shares sold. */
	boughtFor: z.string(),
	/** The first day any of them was bought. */
	firstBought: z.string().nullable(),
	/** Dividends they were paid while held. */
	dividends: z.string(),
	/** `soldFor` + `dividends` − `boughtFor`. */
	gain: z.string(),
	/** `gain` ÷ `boughtFor`: 0.12 is up 12%. */
	change: z.number().nullable(),
	/** The same money in the baseline, taken out on the sale days. Null without its prices. */
	sameInBaseline: z.string().nullable(),
	/** The baseline's `change` on the same money. */
	baselineChange: z.number().nullable(),
	/** `soldFor` − `sameInBaseline`: + ahead of the baseline while held, − behind. */
	vsBaseline: z.string().nullable(),
});
export type SoldHeld = z.infer<typeof soldHeldZod>;

export const soldScriptZod = z.object({
	/** The share that was sold. */
	instrumentId: z.string(),
	symbol: z.string(),
	name: z.string(),
	/** Some of it is still held: only part was sold. */
	stillHeld: z.boolean(),
	/** The accounts it was sold from. */
	soldFrom: z.array(z.object({ accountId: z.string(), label: z.string() })),
	sales: z.number().int(),
	firstSold: z.string(),
	lastSold: z.string(),
	/** Shares sold, in each sale day's terms. */
	quantity: z.string(),
	/** What the sales brought in. */
	soldFor: z.string(),
	/** Null when some of the shares sold were bought before the statements begin. */
	held: soldHeldZod.nullable(),
});
export type SoldScript = z.infer<typeof soldScriptZod>;

export const soldZod = z.object({
	scope: returnsZod.shape.scope,
	/** Only the sales made in it (after `since`, up to `to`) are listed and added up; each is still judged in full. */
	window: figuresWindowZod.pick({ since: true, to: true, whole: true }),
	total: z.object({
		/** Every sale listed. */
		soldFor: z.string(),
		/** The scripts with a comparison while held, added up. */
		held: z.object({
			boughtFor: z.string(),
			soldFor: z.string(),
			dividends: z.string(),
			sameInBaseline: z.string(),
			vsBaseline: z.string(),
			/** As on a script: the shares' change while held, and the baseline's on the same money. */
			change: z.number().nullable(),
			baselineChange: z.number().nullable(),
			/** Scripts ahead of the baseline while held, and behind it. */
			ahead: z.number().int(),
			behind: z.number().int(),
			/** Scripts left out: their buys are not in the statements, or the baseline has no prices then. */
			unknown: z.number().int(),
		}),
		/**
		 * The scripts sold at a profit and at a loss (`held.gain`, which counts
		 * dividends), each counted and added up; a loss as a positive amount.
		 * Those whose buys are not all in the statements are left out.
		 */
		exits: z.object({
			profit: z.object({ count: z.number().int(), amount: z.string() }),
			loss: z.object({ count: z.number().int(), amount: z.string() }),
			unknown: z.number().int(),
		}),
	}),
	/** The newest sale first. */
	scripts: z.array(soldScriptZod),
});
export type Sold = z.infer<typeof soldZod>;
