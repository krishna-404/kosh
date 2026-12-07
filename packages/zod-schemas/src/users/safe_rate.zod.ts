import { z } from "zod";

/**
 * The yearly return a person could have had with no risk at all, which Sharpe
 * and Sortino measure against: theirs to set (a fixed deposit's rate, a
 * T-bill's), else this.
 */
export const DEFAULT_SAFE_RATE = 0.065;

/** The rate in use (a fraction: 0.065 is 6.5%), and whether the person chose it. */
export const safeRateStateZod = z.object({
	rate: z.number(),
	chosen: z.boolean(),
});
export type SafeRateState = z.infer<typeof safeRateStateZod>;

/** A rate from 0% to 20% a year, to two decimal places of a percent; null goes back to the default. */
export const setSafeRateInputZod = z.object({
	rate: z
		.number()
		.min(0)
		.max(0.2)
		.refine((r) => Math.abs(r * 10_000 - Math.round(r * 10_000)) < 1e-6, {
			message: "Give the rate to at most two decimal places of a percent.",
		})
		.nullable(),
});
