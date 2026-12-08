import { z } from "zod";
import { figuresWindowZod, returnsZod, scopeZod, spanInputZod } from "./money.zod.js";

/**
 * What selling did: each sale's profit or loss, its shares while held against
 * the same money in the person's baseline, and whether selling was right.
 * Amounts are decimal strings in rupees; a figure is null when a price it
 * needs is missing.
 *
 * - While held: the shares a sale took (the oldest first), from the days
 *   they were bought to the day they were sold, against the same money in
 *   the person's baseline — the same rupees in on the same buy days, the
 *   same dividends out, the rest out on the sale day.
 * - Had they been kept: the same shares from the sale day to today
 *   (followed through every split, bonus and merger since, with the
 *   dividends they would have been paid), against what the money from the
 *   sale would have done in the rest of the selection — its time-weighted
 *   return over the same days, so money put in or taken out is no gain —
 *   and in the baseline. Ahead of the selection means selling was wrong.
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

export const soldKeptZod = z.object({
	/** The shares sold, kept to today: what they (or what they became) are worth, with the dividends since. */
	kept: z.string().nullable(),
	/** `kept` ÷ `soldFor` − 1. */
	keptChange: z.number().nullable(),
	/** What sold for moved with the selection's time-weighted return from each sale day to today. */
	inPortfolio: z.string().nullable(),
	portfolioChange: z.number().nullable(),
	/** The same money in the baseline from each sale day to today. */
	inBaseline: z.string().nullable(),
	baselineChange: z.number().nullable(),
	/** `kept` − `inPortfolio`: + keeping would have done better (selling was wrong), − selling was right. */
	vsPortfolio: z.string().nullable(),
	/**
	 * `keptChange` − `portfolioChange`, to a tenth of a point: what says whether
	 * selling was right. + keeping would have done better, − selling was right, 0 level.
	 */
	gap: z.number().nullable(),
	/** `kept` − `inBaseline`: + keeping would have beaten the baseline. */
	vsBaseline: z.string().nullable(),
});
export type SoldKept = z.infer<typeof soldKeptZod>;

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
	ifKept: soldKeptZod,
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
		/** The scripts with a price today and the selection's return since their sales, added up. */
		ifKept: z.object({
			soldFor: z.string(),
			kept: z.string(),
			inPortfolio: z.string(),
			keptChange: z.number().nullable(),
			portfolioChange: z.number().nullable(),
			vsPortfolio: z.string(),
			/** As on a script: `keptChange` − `portfolioChange`, to a tenth of a point. */
			gap: z.number().nullable(),
			/** Over the same scripts; null when the baseline has no prices for one of them. */
			inBaseline: z.string().nullable(),
			baselineChange: z.number().nullable(),
			vsBaseline: z.string().nullable(),
			/** Scripts where selling was right (kept, they would have done worse than the selection), and wrong. */
			right: z.number().int(),
			wrong: z.number().int(),
			/** Scripts left out: no price today. */
			unknown: z.number().int(),
			/** The day "today" is: the selection's latest day. */
			today: z.string(),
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
