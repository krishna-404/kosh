import { z } from "zod";

/** The benchmark a person compares everything with first, when they have not chosen one. */
export const DEFAULT_BASELINE = "nifty50";

/** One benchmark the money can be compared with ("NIFTY 50", "Gold"). */
export const baselineOptionZod = z.object({ slug: z.string(), name: z.string() });
export type BaselineOption = z.infer<typeof baselineOptionZod>;

/** The one this person compares with, and the ones they could choose instead. */
export const baselineStateZod = z.object({
	chosen: baselineOptionZod,
	options: z.array(baselineOptionZod),
});
export type BaselineState = z.infer<typeof baselineStateZod>;

export const setBaselineInputZod = z.object({ slug: z.string().min(1).max(40) });
