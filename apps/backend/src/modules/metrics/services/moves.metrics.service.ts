import { db } from "@backend/db/db";
import { loadCloses } from "@backend/modules/market-data/services/prices.market.service";
import type {
	DateRange,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import type {
	MovePeriod,
	Moves,
	PeriodMoves,
	ScriptMove,
} from "@connected-repo/zod-schemas/kosh/moves.zod";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { addDays, money } from "./dates.metrics";
import {
	latestMarketDay,
	marketDayOnOrBefore,
	periodFrom,
	priceMove,
	type ShareFactor,
} from "./moves.metrics";
import {
	coreReturns,
	loadSelection,
	resolveScope,
} from "./returns.metrics.service";

// How things moved (`money.moves`): over each rolling period the header
// offers, and over the days picked by hand, for the selection and for each
// script held now, each against the person's main baseline over the same
// days. Weak scripts first, so the ones falling behind are the ones seen.

const ROLLING = ["1d", "1w", "1m", "3m", "1y", "3y", "5y", "all"] as const;

export async function getMoves(
	scopeInput: Scope,
	range: DateRange | null = null,
): Promise<Moves> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const { closes: benchmarkCloses, baseline } = await loadBenchmarks();
	const market = benchmarkCloses.get(baseline?.instrumentId ?? "");
	const days = latestMarketDay(market, selection.today);
	const result = {
		scope: {
			kind: scope.kind,
			label: scope.label,
			accounts: scope.accountIds.length,
		},
		baseline: baseline && { slug: baseline.slug, name: baseline.name },
		periods: [] as PeriodMoves[],
		empty: selection.start === null,
	};
	// Without a baseline's prices there is no market calendar to measure by.
	if (selection.start === null || !days) return result;

	// What is held now, across the selection, and what changed share counts.
	const held = new Map<string, number>();
	const factors = new Map<string, Map<string, ShareFactor>>();
	for (const s of selection.series) {
		for (const [id, quantity] of s.quantities)
			held.set(id, (held.get(id) ?? 0) + quantity);
		for (const e of s.events) {
			if (e.counterpartId !== null) continue;
			const mine = factors.get(e.instrumentId) ?? new Map();
			// The same split, seen in each account that held the share.
			mine.set(e.date, { date: e.date, factor: e.factor });
			factors.set(e.instrumentId, mine);
		}
	}
	const ids = [...held].filter(([, q]) => q > 1e-9).map(([id]) => id);
	const start = selection.start;
	const spans: { period: MovePeriod; from: string; to: string }[] = ROLLING.map(
		(period) => ({
			period,
			from: periodFrom(period, market, days, start),
			to: days.latest,
		}),
	);
	if (range) {
		const to = marketDayOnOrBefore(market, range.to);
		const from = marketDayOnOrBefore(market, addDays(range.from, -1));
		if (from < to) spans.push({ period: "range", from, to });
	}
	const earliest = spans.map((s) => s.from).sort()[0] as string;
	const closes = await loadCloses(ids, addDays(earliest, -14));
	const instruments =
		ids.length === 0
			? []
			: await db.instruments
					.where({ id: { in: ids } })
					.select("id", "symbolCanonical", "name");

	for (const { period, from, to } of spans) {
		const base = priceMove(market, from, to, []);
		const core = coreReturns(selection, { from, to });
		const moved = core.flows.reduce((sum, f) => sum + f.amount, 0);
		const portfolioMove = core.twr?.cumulative ?? null;

		const scripts: ScriptMove[] = [];
		for (const instrument of instruments) {
			const series = closes.get(instrument.id);
			const price = series?.closes.at(-1);
			// Held now, priced at the latest close; a range in the past moves the same shares.
			if (price === undefined) continue;
			const value = (held.get(instrument.id) ?? 0) * price;
			const move = priceMove(series, from, to, [
				...(factors.get(instrument.id)?.values() ?? []),
			]);
			scripts.push({
				instrumentId: instrument.id,
				symbol: instrument.symbolCanonical,
				name: instrument.name,
				value: money(value),
				move,
				versus: move === null || base === null ? null : move - base,
				change: move === null ? null : money((value * move) / (1 + move)),
			});
		}
		const rank = (s: ScriptMove) => s.versus ?? s.move;
		scripts.sort((a, b) => {
			const x = rank(a);
			const y = rank(b);
			if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
			return x - y || a.symbol.localeCompare(b.symbol);
		});

		result.periods.push({
			period,
			from,
			to,
			portfolio: {
				change: money(core.closing - core.opening - moved),
				move: portfolioMove,
				versus:
					portfolioMove === null || base === null ? null : portfolioMove - base,
			},
			baseline: base,
			scripts,
			ahead: scripts.filter((s) => s.versus !== null && s.versus >= 0).length,
			behind: scripts.filter((s) => s.versus !== null && s.versus < 0).length,
		});
	}
	return result;
}
