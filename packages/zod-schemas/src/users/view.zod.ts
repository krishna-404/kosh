import { z } from "zod";
import { dateRangeZod, periodZod, scopeZod } from "../kosh/money.zod.js";

/**
 * How a person looks at their money everywhere in Kosh, chosen once in the
 * header and kept with their login: over what stretch of time, compared with
 * what, and which kinds of investment count.
 */

/**
 * Something the same money can be compared with:
 * - `benchmark` — a market Kosh tracks by name (`nifty50`, `gold`, and any
 *   index fund Kosh's list carries), priced from its fund's NAV;
 * - `instrument` — any share, ETF or fund Kosh knows;
 * - `scope` — one of the person's own accounts, people or groups, by its
 *   time-weighted return (what its investments did, money in and out aside).
 */
export const baselineRefZod = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("benchmark"), slug: z.string().min(1).max(40) }),
	z.object({ kind: z.literal("instrument"), id: z.string().min(1).max(40) }),
	z.object({ kind: z.literal("scope"), scope: scopeZod }),
]);
export type BaselineRef = z.infer<typeof baselineRefZod>;

/**
 * What can be picked: a ref, or a fund from AMFI's list that Kosh does not
 * price yet (by its scheme code). Picking one makes it an instrument Kosh
 * prices, and the view keeps the instrument.
 */
export const baselinePickZod = z.union([
	baselineRefZod,
	z.object({ kind: z.literal("fund"), code: z.string().regex(/^\d{1,10}$/) }),
]);
export type BaselinePick = z.infer<typeof baselinePickZod>;

/** The benchmark compared with first, when a person has not chosen. */
export const DEFAULT_BASELINE = "nifty50";

/** At most this many to compare with at once: the main one and five others. */
export const MAX_BASELINES = 6;

/** What counts: shares and equity funds, F&O, and gold and silver. */
export const VIEW_KINDS = ["equity", "fno", "commodity"] as const;
export const viewKindZod = z.enum(VIEW_KINDS);
export type ViewKind = z.infer<typeof viewKindZod>;

/**
 * F&O counts in the return only beside both equity and commodity: then the
 * figures are the account as its statements show it, F&O's result a gain or
 * a loss like any other. Otherwise F&O is kept apart (ADR-032).
 */
export const fnoInReturn = (kinds: readonly ViewKind[]): boolean =>
	VIEW_KINDS.every((k) => kinds.includes(k));

export const viewZod = z.object({
	period: periodZod,
	/** Days picked by hand; while set, it is shown instead of the period. */
	range: dateRangeZod.nullable(),
	/** The first is the main one: every "ahead of" / "behind" is against it. */
	baselines: z.array(baselineRefZod).min(1).max(MAX_BASELINES),
	kinds: z.array(viewKindZod).min(1),
});
export type View = z.infer<typeof viewZod>;

/** A baseline as the screens name it. */
export const baselineChoiceZod = z.object({
	ref: baselinePickZod,
	/** A stable key for lists and for the figures that name it (`benchmarks[].slug`). */
	key: z.string(),
	/** "NIFTY 50", "Force Motors", "Ansuman · Zerodha". */
	name: z.string(),
	/** What it is: a market index, a share, a fund, or the person's own money. */
	kind: z.enum(["index", "share", "fund", "yours"]),
	/** Prices are still on their way: nothing is compared with it until they come. */
	waiting: z.boolean(),
});
export type BaselineChoice = z.infer<typeof baselineChoiceZod>;

/** The person's view, with each baseline named. */
export const viewStateZod = z.object({
	view: viewZod,
	baselines: z.array(baselineChoiceZod),
});
export type ViewState = z.infer<typeof viewStateZod>;

/** Change some of it: what is left out stays as it is. */
export const setViewInputZod = viewZod
	.extend({ baselines: z.array(baselinePickZod).min(1).max(MAX_BASELINES) })
	.partial();
export type SetViewInput = z.infer<typeof setViewInputZod>;

/** What can be chosen to compare with, for a few typed letters (or the usual ones, for none). */
export const baselineSearchInputZod = z.object({ text: z.string().max(60).default("") });
export const baselineSearchZod = z.array(baselineChoiceZod);
