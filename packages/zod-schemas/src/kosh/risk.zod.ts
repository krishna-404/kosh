import { z } from "zod";

const datedRateZod = z.object({ date: z.string(), value: z.number() });

/**
 * What stands behind the ride figures, for their notes: the same days they
 * were measured on, said in a person's own money, and drawn.
 */
export const riskDetailZod = z.object({
	/** What a safe deposit pays a year — what Sharpe and Sortino measure the extra against. */
	safeRate: z.number(),
	/** Market days measured. */
	days: z.number().int(),
	/** The return a year over those market days, compounded — what Sharpe and Sortino start from. */
	yearly: z.number(),
	/** The swing a year counting only the falls below the safe rate — Sortino's divisor. */
	downside: z.number().nullable(),
	/** A typical day's move either way: volatility ÷ √252. */
	typicalDay: z.number().nullable(),
	/** That move on what is held today, in rupees. */
	typicalDayAmount: z.string().nullable(),
	/** Where about 2 years in 3 land: the yearly return, give or take the volatility. */
	typicalYear: z.object({ low: z.number(), high: z.number() }).nullable(),
	/** `yearly` minus `safeRate`: the extra that Sharpe and Sortino divide. */
	excess: z.number(),
	upDays: z.number().int(),
	downDays: z.number().int(),
	bestDay: datedRateZod.nullable(),
	worstDay: datedRateZod.nullable(),
	/** Each calendar month's return, oldest first ("2026-03"). */
	months: z.array(z.object({ month: z.string(), value: z.number() })),
	upMonths: z.number().int(),
	downMonths: z.number().int(),
	/** The money's own return a year (XIRR) minus the holdings' (TWR): what the timing of deposits and withdrawals did. */
	timing: z.number().nullable(),
	/** ₹100 kept in from the window's start, on each of `chart.dates`. */
	growth: z.array(z.number()),
	/** How far below its highest so far, on each of `chart.dates` (0 or less; the deepest since the date before). */
	underwater: z.array(z.number()),
	/** The biggest fall, in the person's own money and since. */
	fall: z
		.object({
			/** The first day back at the high it fell from; null while it is not. */
			recovered: z.string().nullable(),
			/** How far below its highest ever it is today. */
			belowNow: z.number(),
			/** The same fall on what is held today, in rupees. */
			onToday: z.string(),
		})
		.nullable(),
	/** The same figures for each benchmark, over the same days — the baseline first. */
	benchmarks: z.array(
		z.object({
			slug: z.string(),
			name: z.string(),
			yearly: z.number().nullable(),
			volatility: z.number().nullable(),
			sharpe: z.number().nullable(),
			sortino: z.number().nullable(),
			fall: z.number().nullable(),
		}),
	),
});
export type RiskDetail = z.infer<typeof riskDetailZod>;
