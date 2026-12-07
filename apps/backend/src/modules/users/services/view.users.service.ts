import { db } from "@backend/db/db";
import {
	fundInstrument,
	trackSince,
} from "@backend/modules/market-data/services/funds.market.service";
import {
	type Benchmark,
	listBenchmarks,
} from "@backend/modules/market-data/services/prices.market.service";
import {
	addDays,
	todayInIndia,
	yearsBefore,
} from "@backend/modules/metrics/services/dates.metrics";
import { resolveScope } from "@backend/modules/metrics/services/selection.metrics.service";
import {
	DEFAULT_PERIOD,
	type Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import {
	type BaselineChoice,
	type BaselinePick,
	type BaselineRef,
	DEFAULT_BASELINE,
	type SetViewInput,
	VIEW_KINDS,
	type View,
	type ViewState,
	viewZod,
} from "@connected-repo/zod-schemas/users/view.zod";
import { ORPCError } from "@orpc/server";

// How a person looks at their money everywhere (`users.view`): the period or
// the days picked, what it is compared with (the main baseline first), and
// which kinds count. Chosen once in the header; every page reads it.

/** A stable key for a baseline: the benchmark's slug, else what it points at. */
export function keyOf(ref: BaselinePick): string {
	switch (ref.kind) {
		case "benchmark":
			return ref.slug;
		case "instrument":
			return `i:${ref.id}`;
		case "fund":
			return `f:${ref.code}`;
		case "scope":
			return ref.scope.kind === "everything"
				? "s:everything"
				: `s:${ref.scope.kind}:${ref.scope.id}`;
	}
}

/** The benchmarks, the chosen (or default) one first: the view before anything is picked. */
function defaultView(list: readonly Benchmark[], legacy: string | null): View {
	const main =
		list.find((b) => b.slug === legacy) ??
		list.find((b) => b.slug === DEFAULT_BASELINE);
	const ordered = main ? [main, ...list.filter((b) => b !== main)] : list;
	return {
		period: DEFAULT_PERIOD,
		range: null,
		baselines: ordered.map((b) => ({ kind: "benchmark", slug: b.slug })),
		// F&O is added in only when asked (ADR-032).
		kinds: VIEW_KINDS.filter((k) => k !== "fno"),
	};
}

/** The view kept with this login, or the default one (also for system code, with no login). */
export async function loadView(userId: string | undefined): Promise<View> {
	const row = userId
		? await db.users.findOptional(userId).select("view", "baseline")
		: undefined;
	const kept = viewZod.safeParse(row?.view);
	if (kept.success) return kept.data;
	return defaultView(await listBenchmarks(), row?.baseline ?? null);
}

/** Each baseline as the screens name it; one that can no longer be seen is left out. */
export async function nameBaselines(
	refs: readonly BaselinePick[],
): Promise<BaselineChoice[]> {
	const benchmarks = await listBenchmarks();
	const ids = refs.flatMap((r) => (r.kind === "instrument" ? [r.id] : []));
	const instruments =
		ids.length === 0
			? []
			: await db.instruments
					.where({ id: { in: ids } })
					.select("id", "name", "kind", "slug", "pricedThrough");
	const out: BaselineChoice[] = [];
	for (const ref of refs) {
		const key = keyOf(ref);
		if (ref.kind === "benchmark") {
			const b = benchmarks.find((x) => x.slug === ref.slug);
			if (b)
				out.push({ ref, key, name: b.name, kind: "index", waiting: false });
		} else if (ref.kind === "instrument") {
			const i = instruments.find((x) => x.id === ref.id);
			if (!i) continue;
			out.push({
				ref,
				key,
				name: i.name,
				kind: i.slug ? "index" : i.kind === "equity" ? "share" : "fund",
				waiting: i.pricedThrough === null,
			});
		} else if (ref.kind === "scope") {
			const label = await scopeLabel(ref.scope);
			if (label)
				out.push({ ref, key, name: label, kind: "yours", waiting: false });
		}
	}
	return out;
}

/** What one of the person's own selections is called, or null when they cannot see it. */
async function scopeLabel(scope: Scope): Promise<string | null> {
	try {
		return (await resolveScope(scope)).label;
	} catch {
		return null;
	}
}

export async function viewState(userId: string): Promise<ViewState> {
	const view = await loadView(userId);
	return { view, baselines: await nameBaselines(view.baselines) };
}

/** The day prices for a new baseline are wanted from: a week before anyone's first money in Kosh. */
async function pricesWantedFrom(): Promise<string> {
	const [firstTrade, firstFlow] = await Promise.all([
		db.trades.unscope("default").where({ isLive: true }).min("tradeDate"),
		db.cashFlows.unscope("default").where({ isLive: true }).min("flowDate"),
	]);
	const first = [firstTrade, firstFlow]
		.filter((d): d is string => typeof d === "string")
		.sort()[0];
	return first ? addDays(first, -7) : yearsBefore(todayInIndia(), 5);
}

const unknown = (message: string) =>
	new ORPCError("BAD_REQUEST", {
		message,
		data: { code: "UNKNOWN_BASELINE" },
	});

/** A pick made into what the view keeps; a fund becomes an instrument Kosh prices. */
async function settle(
	pick: BaselinePick,
	since: () => Promise<string>,
): Promise<BaselineRef> {
	switch (pick.kind) {
		case "benchmark": {
			const all = await listBenchmarks();
			if (!all.some((b) => b.slug === pick.slug))
				throw unknown("That is not something Kosh can compare with.");
			return pick;
		}
		case "instrument": {
			const found = await db.instruments
				.where({ id: pick.id })
				.select("id", "priceSource", "isin")
				.takeOptional();
			if (!found || (!found.priceSource && !found.isin))
				throw unknown("Kosh has no prices for that one.");
			await trackSince(found.id, await since());
			return pick;
		}
		case "fund": {
			const id = await fundInstrument(pick.code, await since());
			if (!id) throw unknown("AMFI's list has no such fund.");
			return { kind: "instrument", id };
		}
		case "scope":
			if ((await scopeLabel(pick.scope)) === null)
				throw unknown("You cannot see that one.");
			return pick;
	}
}

/** Change some of the view; what is left out stays. Baselines are kept once each, in the order given. */
export async function setView(
	userId: string,
	input: SetViewInput,
): Promise<ViewState> {
	const current = await loadView(userId);
	let wanted: string | undefined;
	const since = async () => {
		wanted ??= await pricesWantedFrom();
		return wanted;
	};
	const baselines = input.baselines
		? await Promise.all(input.baselines.map((p) => settle(p, since)))
		: current.baselines;
	const seen = new Set<string>();
	const view: View = {
		period: input.period ?? current.period,
		range: input.range === undefined ? current.range : input.range,
		baselines: baselines.filter((b) => {
			const key = keyOf(b);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		}),
		kinds: input.kinds ? [...new Set(input.kinds)] : current.kinds,
	};
	await db.users.find(userId).update({ view });
	return viewState(userId);
}
