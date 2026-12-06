import { z } from "zod";
import { returnsZod, scopeZod } from "./money.zod.js";

/**
 * What selling did: each script sold, set against the same shares kept
 * instead — what they would be worth today (after any split, bonus or
 * merger since) and the dividends they would have paid. Amounts are decimal
 * strings in rupees; a figure is null when a price today is missing.
 *
 * `result` is the sale's side of it: what the sales brought in, less what
 * keeping would have come to. Positive, selling saved money; negative, it
 * cost money.
 */

export const soldInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
});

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
	/** Shares sold, in that day's terms. */
	quantity: z.string(),
	/** What the sales brought in. */
	soldFor: z.string(),
	/** The same shares kept: what they (or what they became) are worth today. */
	worthToday: z.string().nullable(),
	/** What they would have been paid in dividends since. */
	dividends: z.string(),
	/** `soldFor` − (`worthToday` + `dividends`): + saved by selling, − cost by it. */
	result: z.string().nullable(),
	/** How the kept shares did from the sale to today, dividends in: 0.38 is up 38%. */
	sinceSold: z.number().nullable(),
	/** The oldest close behind `worthToday`. */
	priceDate: z.string().nullable(),
});
export type SoldScript = z.infer<typeof soldScriptZod>;

export const soldZod = z.object({
	scope: returnsZod.shape.scope,
	/** Every script with a figure, added up. Scripts with no price today are left out and counted. */
	total: z.object({
		soldFor: z.string(),
		worthToday: z.string(),
		dividends: z.string(),
		result: z.string(),
		/** Scripts now lower than when sold, dividends in: selling saved money. */
		saved: z.number().int(),
		/** Scripts now higher: selling cost money. */
		cost: z.number().int(),
		unpriced: z.number().int(),
	}),
	/** Largest result first, either way. */
	scripts: z.array(soldScriptZod),
});
export type Sold = z.infer<typeof soldZod>;
