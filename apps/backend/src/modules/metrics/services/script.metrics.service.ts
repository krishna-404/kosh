import { closeOn } from "@backend/modules/market-data/services/prices.market.service";
import type {
	DateRange,
	Period,
	Scope,
	Script,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { ORPCError } from "@orpc/server";
import { shareHistory } from "./history.metrics.service";
import { buildHoldings } from "./holdings.metrics.service";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { describeWindow, windowFor } from "./window.metrics";

// One script across the accounts in view: its figures over the header's
// window (as on Holdings), everything that ever happened to it, and its
// price over the window beside the main baseline's on the same days.

/** The most points the price chart gets; longer spans are sampled evenly. */
const CHART_POINTS = 180;

export async function getScript(
	scopeInput: Scope,
	instrumentId: string,
	period: Period,
	range: DateRange | null,
): Promise<Script> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);
	const window = describeWindow(selection, w);
	const { holdings, closes, baselineCloses, labels } = await buildHoldings(
		selection,
		w,
		window,
	);
	const holding = holdings.find((h) => h.instrumentId === instrumentId);
	// Not traded in anything the caller can see: as far as they can tell, it is not there.
	if (!holding)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "Holding not found",
		});

	// The whole story, whatever the window: what came before explains what is held.
	const history = await shareHistory({
		instrumentId,
		series: selection.series,
		label: (accountId) => labels.get(accountId)?.label ?? "An account",
	});
	const firstTrade = history.filter((e) => e.kind === "trade").at(-1);

	// The price over the window, from the first buy when that is later.
	const series = closes.get(instrumentId);
	const bought = firstTrade?.date ?? selection.today;
	const from = bought > w.from ? bought : w.from;
	const points = series
		? series.dates
				.map((d, i) => ({ d, c: series.closes[i] as number }))
				.filter((p) => p.d >= from && p.d <= w.to)
		: [];
	const step = Math.max(1, Math.ceil(points.length / CHART_POINTS));
	const sampled = points.filter(
		(_, i) => i % step === 0 || i === points.length - 1,
	);
	return {
		holding,
		window,
		history,
		chart: {
			dates: sampled.map((p) => p.d),
			closes: sampled.map((p) => p.c),
			baseline: sampled.map((p) => closeOn(baselineCloses, p.d)),
		},
	};
}
