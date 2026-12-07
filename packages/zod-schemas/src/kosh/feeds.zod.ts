import { z } from "zod";

// Kosh's team's view of every outside source and scheduled job: whether each
// works, since when it fails and why, when it last worked; when prices last
// came in; and the held shares Kosh has no price for. No amounts, no names.

const feedSourceZod = z.object({
	/** The key it is recorded under: `nse_prices`, `broker:dhan`, `job:…`. */
	source: z.string(),
	/** What people call it: "NSE's daily price files". */
	name: z.string(),
	kind: z.enum(["source", "job", "broker"]),
	ok: z.boolean(),
	/** Tries in a row that failed (0 while it works). */
	failures: z.number().int(),
	lastError: z.string().nullable(),
	lastCheckedAt: z.number(),
	lastOkAt: z.number().nullable(),
	failingSince: z.number().nullable(),
});

export const feedsZod = z.object({
	sources: z.array(feedSourceZod),
	prices: z.object({
		/** The newest NSE close Kosh has. */
		nseThrough: z.string().nullable(),
		/** Some held share is priced from BSE's files. */
		bseInUse: z.boolean(),
		bseThrough: z.string().nullable(),
		/** The newest fund price (NAV). */
		fundsThrough: z.string().nullable(),
	}),
	/** Held shares with no price at all (valued at their last trade). */
	unpriced: z.array(z.string()),
	/** Corporate actions waiting on a superadmin. */
	actionsToDecide: z.number().int(),
});
export type Feeds = z.infer<typeof feedsZod>;
