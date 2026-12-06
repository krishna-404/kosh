import { db } from "@backend/db/db";
import { getRequestContext } from "@backend/lib/request-context";
import {
	type Benchmark,
	type CloseSeries,
	listBenchmarks,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import { DEFAULT_BASELINE } from "@connected-repo/zod-schemas/users/baseline.zod";

// Which benchmarks "the same money" is compared with, and which one comes
// first: the person's own choice (`users.baseline`), else NIFTY 50. Every
// "ahead of / behind" in the app — the hero, the scripts, the groups, each
// account's row — is against that one.

/** The benchmark `slug` names, else the default, else the first there is. */
export function pickBaseline(
	list: readonly Benchmark[],
	slug: string | null,
): Benchmark | null {
	return (
		list.find((b) => b.slug === slug) ??
		list.find((b) => b.slug === DEFAULT_BASELINE) ??
		list[0] ??
		null
	);
}

/** The slug a person chose, or null when they have not chosen (or cannot be told apart: system code). */
async function chosenSlug(userId: string | undefined): Promise<string | null> {
	if (!userId) return null;
	const row = await db.users.findOptional(userId).select("baseline");
	return row?.baseline ?? null;
}

/** The caller's baseline first, the rest in their usual order. */
export function baselineFirst(
	list: readonly Benchmark[],
	baseline: Benchmark | null,
): Benchmark[] {
	return baseline
		? [baseline, ...list.filter((b) => b !== baseline)]
		: [...list];
}

/**
 * The benchmarks with the caller's baseline first, their closes, and which
 * one is the baseline (null only when no benchmark is set up at all).
 */
export async function loadBenchmarks(): Promise<{
	list: Benchmark[];
	closes: Map<string, CloseSeries>;
	baseline: Benchmark | null;
}> {
	const all = await listBenchmarks();
	const baseline = pickBaseline(
		all,
		await chosenSlug(getRequestContext()?.userId),
	);
	return {
		list: baselineFirst(all, baseline),
		closes: await loadCloses(all.map((b) => b.instrumentId)),
		baseline,
	};
}
