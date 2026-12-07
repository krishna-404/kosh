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
import { money } from "./dates.metrics";
import { loadHeldScripts, movesOver } from "./held_moves.metrics.service";
import {
	latestMarketDay,
	periodFrom,
	priceMove,
	rangeSpan,
} from "./moves.metrics";
import { groupBySector, together } from "./sectors.metrics";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { coreReturns } from "./window.metrics";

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

	const start = selection.start;
	const spans: { period: MovePeriod; from: string; to: string }[] = ROLLING.map(
		(period) => ({
			period,
			from: periodFrom(period, market, days, start),
			to: days.latest,
		}),
	);
	const picked = range && rangeSpan(market, range);
	if (picked) spans.push({ period: "range", ...picked });
	const earliest = spans.map((s) => s.from).sort()[0] as string;
	const held = await loadHeldScripts(selection, earliest);

	for (const { period, from, to } of spans) {
		const base = priceMove(market, from, to, []);
		const core = coreReturns(selection, { from, to });
		const moved = core.flows.reduce((sum, f) => sum + f.amount, 0);
		const portfolioMove = core.twr?.cumulative ?? null;
		const scripts: ScriptMove[] = movesOver(held, { from, to }, market);
		const sectors = [...groupBySector(scripts)].map(([sector, list]) => {
			const { value, move } = together(list);
			return {
				sector,
				value: money(value),
				move,
				versus: move === null || base === null ? null : move - base,
			};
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
			sectors,
			ahead: scripts.filter((s) => s.versus !== null && s.versus >= 0).length,
			behind: scripts.filter((s) => s.versus !== null && s.versus < 0).length,
		});
	}
	return result;
}
