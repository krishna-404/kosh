import { db } from "@backend/db/db";
import { listBenchmarks } from "@backend/modules/market-data/services/prices.market.service";
import {
	baselineFirst,
	pickBaseline,
} from "@backend/modules/metrics/services/benchmarks.metrics.service";
import type { BaselineState } from "@connected-repo/zod-schemas/users/baseline.zod";
import { ORPCError } from "@orpc/server";

// The one benchmark a person compares their money with first. Chosen once,
// in their profile or beside the overview's comparison; every screen reads it.

/** The baseline this person compares with, and every one they could choose. */
export async function baselineState(userId: string): Promise<BaselineState> {
	const all = await listBenchmarks();
	const row = await db.users.findOptional(userId).select("baseline");
	const chosen = pickBaseline(all, row?.baseline ?? null);
	if (!chosen)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "No benchmark is set up yet.",
		});
	const option = (b: { slug: string; name: string }) => ({
		slug: b.slug,
		name: b.name,
	});
	return {
		chosen: option(chosen),
		options: baselineFirst(all, null).map(option),
	};
}

/** Compare with `slug` from now on. Only a benchmark Kosh has prices for can be chosen. */
export async function setBaseline(
	userId: string,
	slug: string,
): Promise<BaselineState> {
	const all = await listBenchmarks();
	if (!all.some((b) => b.slug === slug))
		throw new ORPCError("BAD_REQUEST", {
			message: "That is not something Kosh can compare with.",
			data: { code: "UNKNOWN_BASELINE" },
		});
	await db.users.find(userId).update({ baseline: slug });
	return baselineState(userId);
}
