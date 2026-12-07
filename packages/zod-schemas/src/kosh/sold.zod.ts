import { z } from "zod";
import { returnsZod, scopeZod } from "./money.zod.js";

/**
 * What selling did, judged twice and apart. Amounts are decimal strings in
 * rupees; a figure is null when a price it needs is missing.
 *
 * - While held: the shares a sale took (the oldest first), from the days
 *   they were bought to the day they were sold, against the same money in
 *   the person's baseline — the same rupees in on the same buy days, the
 *   same dividends out, the rest out on the sale day.
 * - After the sale: those shares kept instead (followed through every
 *   split, bonus and merger since, with their dividends), against the money
 *   from the sale kept in the portfolio — grown at the portfolio's own
 *   time-weighted rate from the sale to today.
 */

export const soldInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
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

export const soldAfterZod = z.object({
	/** The shares kept instead: what they (or what they became) are worth today. */
	worthToday: z.string().nullable(),
	/** The dividends they would have been paid since. */
	dividends: z.string(),
	/** `worthToday` + `dividends`. */
	kept: z.string().nullable(),
	/** `kept` ÷ `soldFor` − 1. */
	keptChange: z.number().nullable(),
	/** The money from the sales, grown as the portfolio grew since. */
	inPortfolio: z.string(),
	/** `inPortfolio` ÷ `soldFor` − 1. */
	portfolioChange: z.number(),
	/** `inPortfolio` − `kept`: + selling paid off, − keeping would have done better. */
	result: z.string().nullable(),
});
export type SoldAfter = z.infer<typeof soldAfterZod>;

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
	after: soldAfterZod,
	/** The oldest close behind `after.worthToday`. */
	priceDate: z.string().nullable(),
});
export type SoldScript = z.infer<typeof soldScriptZod>;

export const soldZod = z.object({
	scope: returnsZod.shape.scope,
	total: z.object({
		/** Every sale. */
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
		/** The scripts with a price today, added up. */
		after: z.object({
			soldFor: z.string(),
			kept: z.string(),
			inPortfolio: z.string(),
			result: z.string(),
			/** As on a script: the shares' change since the sales, and the portfolio's on the same money. */
			keptChange: z.number().nullable(),
			portfolioChange: z.number().nullable(),
			/** Scripts the portfolio did better than since the sale, and that did better than it. */
			paidOff: z.number().int(),
			tooSoon: z.number().int(),
			/** Scripts left out: no price today. */
			unpriced: z.number().int(),
		}),
	}),
	/** The newest sale first. */
	scripts: z.array(soldScriptZod),
});
export type Sold = z.infer<typeof soldZod>;
