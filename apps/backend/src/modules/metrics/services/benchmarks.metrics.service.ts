import { getRequestContext } from "@backend/lib/request-context";
import {
	type Benchmark,
	type CloseSeries,
	listBenchmarks,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import {
	loadView,
	nameBaselines,
} from "@backend/modules/users/services/view.users.service";
import type { BaselineChoice } from "@connected-repo/zod-schemas/users/view.zod";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { selectionIndex } from "./window.metrics";

// What "the same money" is compared with: the person's baselines (`users.view`),
// the main one first. Every "ahead of / behind" in the app — the hero, the
// scripts, the groups, each account's row — is against that one; the others
// are shown beside it. A baseline is an index Kosh tracks, a share or fund it
// prices, or one of the person's own selections, taken as a price series by
// its time-weighted return.

/**
 * One baseline. `slug` is its key (a benchmark's slug, else `i:…` or `s:…`)
 * and `instrumentId` where its closes are in the `closes` map (a selection's
 * key stands in for one).
 */
interface Baseline extends Benchmark {
	/** What stands in for it, in words. */
	proxy: string;
}

const PROXY: Record<string, string> = {
	nifty50:
		"the NAV of a NIFTY 50 index fund — what an investor could really have earned, dividends included",
	gold: "the NAV of a gold fund",
};

function proxyOf(c: BaselineChoice): string {
	if (PROXY[c.key]) return PROXY[c.key] as string;
	switch (c.kind) {
		case "index":
			return `the NAV of a fund that follows ${c.name}`;
		case "share":
			return `the price of ${c.name}, through any split or bonus`;
		case "fund":
			return `the NAV of ${c.name}`;
		case "yours":
			return `what the money in ${c.name} did, not counting money put in or taken out`;
	}
}

/**
 * The caller's baselines with the main one first, their closes, and which one
 * is the main one (null only when nothing to compare with is set up at all).
 */
export async function loadBenchmarks(): Promise<{
	list: Baseline[];
	closes: Map<string, CloseSeries>;
	baseline: Baseline | null;
}> {
	const view = await loadView(getRequestContext()?.userId);
	const [named, benchmarks] = await Promise.all([
		nameBaselines(view.baselines),
		listBenchmarks(),
	]);
	const list: Baseline[] = [];
	const own = new Map<string, CloseSeries>();
	for (const c of named) {
		const base = { slug: c.key, name: c.name, proxy: proxyOf(c) };
		if (c.ref.kind === "benchmark") {
			const slug = c.ref.slug;
			const b = benchmarks.find((x) => x.slug === slug);
			if (b) list.push({ ...base, instrumentId: b.instrumentId });
		} else if (c.ref.kind === "instrument") {
			list.push({ ...base, instrumentId: c.ref.id });
		} else if (c.ref.kind === "scope") {
			const scope = await resolveScope(c.ref.scope);
			const index = selectionIndex(await loadSelection(scope.accountIds));
			if (index) own.set(c.key, index);
			list.push({ ...base, instrumentId: c.key });
		}
	}
	const closes = await loadCloses(
		list.filter((b) => !own.has(b.instrumentId)).map((b) => b.instrumentId),
	);
	for (const [key, series] of own) closes.set(key, series);
	return { list, closes, baseline: list[0] ?? null };
}
