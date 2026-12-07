import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import type { MovePeriod } from "@connected-repo/zod-schemas/kosh/moves.zod";
import type { Sectors } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { money } from "./dates.metrics";
import { loadHeldScripts, movesOver } from "./held_moves.metrics.service";
import {
	latestMarketDay,
	periodFrom,
	priceMove,
	rangeSpan,
} from "./moves.metrics";
import { loadSelection, resolveScope } from "./returns.metrics.service";
import { bySector } from "./sectors.metrics";

// The Sectors page (`money.sectors`): every script held now, added up by the
// sector its holdings statement files it under, each sector's move over the
// header's period (or the days picked) against the main baseline over the
// same days. The weakest sector first.

export async function getSectors(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null,
): Promise<Sectors> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const { closes: benchmarkCloses, baseline } = await loadBenchmarks();
	const market = benchmarkCloses.get(baseline?.instrumentId ?? "");
	const days = latestMarketDay(market, selection.today);

	// The days asked for; without the baseline's prices there are none to measure by.
	let span: { period: MovePeriod; from: string; to: string } | null = null;
	if (selection.start !== null && days) {
		const picked = range && rangeSpan(market, range);
		span = picked
			? { period: "range", ...picked }
			: {
					period,
					from: periodFrom(period, market, days, selection.start),
					to: days.latest,
				};
	}

	const held =
		selection.start === null
			? []
			: await loadHeldScripts(selection, span?.from ?? selection.today);
	const base = span ? priceMove(market, span.from, span.to, []) : null;
	// No days to measure: the values and shares still stand, the moves do not.
	const grouped = bySector(movesOver(held, span, base), base);

	return {
		scope: {
			kind: scope.kind,
			label: scope.label,
			accounts: scope.accountIds.length,
		},
		baseline: baseline && { slug: baseline.slug, name: baseline.name },
		period: span?.period ?? (range ? "range" : period),
		from: span?.from ?? null,
		to: span?.to ?? null,
		baselineMove: base,
		total: money(grouped.total),
		sectors: grouped.sectors,
		unknown: grouped.unknown,
		empty: selection.start === null,
	};
}
