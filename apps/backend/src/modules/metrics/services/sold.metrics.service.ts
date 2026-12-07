import { db } from "@backend/db/db";
import { loadCloses } from "@backend/modules/market-data/services/prices.market.service";
import { keptSince } from "@connected-repo/corporate-actions/kept";
import {
	type LotTrade,
	saleLots,
} from "@connected-repo/corporate-actions/lots";
import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { payoutsFor } from "./series_sources.metrics";
import {
	growthIndex,
	movedWith,
	sameMoneyOnSaleDay,
	sameMoneyToday,
	sum,
	worthToday,
} from "./sold_figures.metrics";
import {
	emptySold,
	freshTally,
	soldScript,
	soldTotals,
	type Tally,
} from "./sold_shape.metrics";
import { coreReturns, describeWindow, windowFor } from "./window.metrics";

// What selling did (see `sold.zod.ts`): each sale's profit or loss, its
// shares while held against the same money in the baseline, and the shares
// had they been kept to today against the rest of the portfolio and the
// baseline over the same days.

const orNull = (a: number | null, b: number | null) =>
	a === null || b === null ? null : a + b;

export async function getSold(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null,
): Promise<Sold> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const today = selection.today;
	const summary = {
		kind: scope.kind,
		label: scope.label,
		accounts: scope.accountIds.length,
	};
	// Only the sales made in the header's window are listed; each is still
	// judged in full, from its buys (however long before) to today.
	const w = windowFor(selection, period, range);
	const { since, to, whole } = describeWindow(selection, w);
	const window = { since, to, whole };
	const inWindow = (t: LotTrade) => t.date > w.from && t.date <= w.to;
	const sales = selection.series.flatMap((s) =>
		s.trades.filter((t) => t.side === "sell" && inWindow(t)),
	);
	if (sales.length === 0) return emptySold(summary, window, today);

	// Every share the selection's trades and actions touch: a sale's buys may
	// have been of a company that merged into the one sold, and kept shares
	// may lead on to another.
	const touched = new Set(
		selection.series.flatMap((s) => [
			...s.trades.map((t) => t.instrumentId),
			...s.events.flatMap((e) =>
				e.counterpartId ? [e.instrumentId, e.counterpartId] : [e.instrumentId],
			),
		]),
	);
	// From the first sale ever, not the window's: each sale's figures are then
	// the same whatever window lists it.
	const firstSale = selection.series
		.flatMap((s) =>
			s.trades.filter((t) => t.side === "sell").map((t) => t.date),
		)
		.sort()[0] as string;
	const [payouts, closes, instruments, accounts, benchmarks] =
		await Promise.all([
			payoutsFor([...touched]),
			loadCloses([...touched], firstSale),
			db.instruments
				.where({ id: { in: [...touched] } })
				.select("id", "symbolCanonical", "name"),
			db.brokerAccounts
				.where({ id: { in: selection.series.map((s) => s.accountId) } })
				.select("id", "label"),
			loadBenchmarks(),
		]);
	const baseline = benchmarks.closes.get(
		benchmarks.baseline?.instrumentId ?? "",
	);
	const labelOf = new Map(accounts.map((a) => [a.id, a.label]));
	// A rupee in the portfolio from the first sale on: where the money from
	// each sale went, measured without the money put in or taken out since.
	const portfolio = growthIndex(
		today > firstSale
			? coreReturns(selection, { from: firstSale, to: today }).twr
			: null,
		firstSale,
	);

	const tallies = new Map<string, Tally>();
	for (const s of selection.series)
		for (const lots of saleLots(s.trades, s.events, payouts)) {
			const t = lots.sale;
			if (t.quantity <= 0 || !inWindow(t)) continue;
			const tally =
				tallies.get(t.instrumentId) ?? freshTally(t.instrumentId, t.date);
			tally.soldFrom.set(s.accountId, labelOf.get(s.accountId) ?? "An account");
			tally.sales += 1;
			if (t.date < tally.firstSold) tally.firstSold = t.date;
			if (t.date > tally.lastSold) tally.lastSold = t.date;
			tally.quantity += t.quantity;
			tally.soldFor += t.value;

			// While held: the buys this sale took, against the baseline.
			if (lots.unmatched > 1e-6) tally.known = false;
			tally.boughtFor += sum(lots.bought);
			tally.heldDividends += sum(lots.paid);
			for (const b of lots.bought)
				if (tally.firstBought === null || b.date < tally.firstBought)
					tally.firstBought = b.date;
			tally.sameInBaseline = orNull(
				tally.sameInBaseline,
				sameMoneyOnSaleDay(baseline, lots.bought, lots.paid, t.date),
			);

			// Had they been kept: the same shares to today, against the money
			// in the rest of the portfolio and in the baseline.
			const kept = keptSince(
				t.instrumentId,
				t.quantity,
				t.date,
				s.events,
				payouts,
			);
			const keptNow = worthToday(kept.shares, closes, today);
			tally.kept = orNull(
				tally.kept,
				keptNow === null ? null : keptNow + kept.paid,
			);
			tally.inPortfolio = orNull(
				tally.inPortfolio,
				movedWith(portfolio, t.value, t.date, today),
			);
			tally.inBaseline = orNull(
				tally.inBaseline,
				sameMoneyToday(baseline, t.value, t.date, today),
			);

			tallies.set(t.instrumentId, tally);
		}

	const held = new Set<string>();
	for (const s of selection.series)
		for (const [id, quantity] of s.quantities)
			if (quantity > 1e-9) held.add(id);
	const named = new Map(instruments.map((i) => [i.id, i]));
	const scripts = [...tallies.values()]
		.map((x) => soldScript(x, named, held.has(x.instrumentId)))
		.sort(
			(a, b) =>
				b.lastSold.localeCompare(a.lastSold) || a.name.localeCompare(b.name),
		);
	return { scope: summary, window, total: soldTotals(scripts, today), scripts };
}
