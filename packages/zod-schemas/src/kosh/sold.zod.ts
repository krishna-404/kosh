import { z } from "zod";
import { figuresWindowZod, returnsZod, scopeZod, spanInputZod } from "./money.zod.js";

/**
 * What selling did, judged twice and apart. Amounts are decimal strings in
 * rupees; a figure is null when a price it needs is missing.
 *
 * - While held: the shares a sale took (the oldest first), from the days
 *   they were bought to the day they were sold, against the same money in
 *   the person's baseline — the same rupees in on the same buy days, the
 *   same dividends out, the rest out on the sale day.
 * - After the sale: those shares kept instead (followed through every
 *   split, bonus and merger since, with their dividends), against what the
 *   money from the sale went into — the buys the same person made after it,
 *   the oldest sale's money first, followed to today the same way, plus
 *   what no buy used — and against the same money put into the baseline on
 *   the day of the sale.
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

export const soldAfterZod = z.object({
	/** The shares kept instead: what they (or what they became) are worth today. */
	worthToday: z.string().nullable(),
	/** The dividends they would have been paid since. */
	dividends: z.string(),
	/** `worthToday` + `dividends`. */
	kept: z.string().nullable(),
	/** `kept` ÷ `soldFor` − 1. */
	keptChange: z.number().nullable(),
	/** Rupees from the sales that went into later buys. */
	reinvested: z.string(),
	/** Rupees from the sales no buy has used: not put back into shares. */
	idle: z.string(),
	/** What the money bought, the most first. */
	into: z.array(z.object({ instrumentId: z.string(), symbol: z.string(), amount: z.string() })),
	/** Those buys today, followed as if kept, with their dividends since. Null without a price today. */
	bought: z.string().nullable(),
	/** `bought` + `idle`: what the money from the sales is now. */
	instead: z.string().nullable(),
	/** `instead` ÷ `soldFor` − 1. */
	insteadChange: z.number().nullable(),
	/** `instead` − `kept`: + the switch paid off, − keeping would have done better. */
	result: z.string().nullable(),
	/** The money from the sales put into the baseline on the sale days, today. Null without its prices. */
	inBaseline: z.string().nullable(),
	/** `inBaseline` ÷ `soldFor` − 1. */
	baselineChange: z.number().nullable(),
	/** `inBaseline` − `kept`: + the baseline did better than the shares kept, − they did better. */
	vsBaseline: z.string().nullable(),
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
		/** The scripts with a price today, added up. */
		after: z.object({
			soldFor: z.string(),
			kept: z.string(),
			reinvested: z.string(),
			idle: z.string(),
			bought: z.string(),
			instead: z.string(),
			result: z.string(),
			/** As on a script. */
			keptChange: z.number().nullable(),
			insteadChange: z.number().nullable(),
			/** Switches that paid off, and those keeping would have beaten. */
			paidOff: z.number().int(),
			tooSoon: z.number().int(),
			/** Scripts left out: no price today. */
			unpriced: z.number().int(),
			/** Over the same scripts; null when the baseline has no prices for them. */
			inBaseline: z.string().nullable(),
			baselineChange: z.number().nullable(),
			vsBaseline: z.string().nullable(),
		}),
	}),
	/** The newest sale first. */
	scripts: z.array(soldScriptZod),
});
export type Sold = z.infer<typeof soldZod>;
