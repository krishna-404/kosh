import { db } from "@backend/db/db";
import { loadCloses } from "@backend/modules/market-data/services/prices.market.service";
import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import { keptSince } from "@connected-repo/corporate-actions/kept";
import {
	type LotTrade,
	saleLots,
} from "@connected-repo/corporate-actions/lots";
import {
	type SaleSwitch,
	switchesOf,
} from "@connected-repo/corporate-actions/switches";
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
import { describeWindow, windowFor } from "./window.metrics";

// What selling did, judged twice and apart (see `sold.zod.ts`). While held:
// each sale's shares against the same money in the baseline. After the sale:
// the shares kept instead, against what the money went into — the same
// person's later buys — and against the same money in the baseline.

const orNull = (a: number | null, b: number | null) =>
	a === null || b === null ? null : a + b;

/** One copy of each event: the same share's events reach every account that holds it. */
const eventKey = (e: HoldingEvent) =>
	[
		e.instrumentId,
		e.date,
		e.factor,
		e.counterpartId,
		e.keep,
		e.costFraction,
	].join("|");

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
	if (sales.length === 0) return emptySold(summary, window);

	// Every share the selection's trades and actions touch: a sale's buys may
	// have been of a company that merged into the one sold, kept shares may
	// lead on to another, and the money went into others.
	const touched = new Set(
		selection.series.flatMap((s) => [
			...s.trades.map((t) => t.instrumentId),
			...s.events.flatMap((e) =>
				e.counterpartId ? [e.instrumentId, e.counterpartId] : [e.instrumentId],
			),
		]),
	);
	const firstSale = sales.map((t) => t.date).sort()[0] as string;
	const [payouts, closes, instruments, accounts, benchmarks] =
		await Promise.all([
			payoutsFor([...touched]),
			loadCloses([...touched], firstSale),
			db.instruments
				.where({ id: { in: [...touched] } })
				.select("id", "symbolCanonical", "name"),
			db.brokerAccounts
				.where({ id: { in: selection.series.map((s) => s.accountId) } })
				.select("id", "label", "personId"),
			loadBenchmarks(),
		]);
	const baseline = benchmarks.closes.get(
		benchmarks.baseline?.instrumentId ?? "",
	);
	const events = [
		...new Map(
			selection.series.flatMap((s) => s.events).map((e) => [eventKey(e), e]),
		).values(),
	];
	const labelOf = new Map(accounts.map((a) => [a.id, a.label]));

	// Where each sale's money went: the buys the same person made after it,
	// across their accounts here — never another person's.
	const personOf = new Map(accounts.map((a) => [a.id, a.personId]));
	const tradesOf = new Map<string, LotTrade[]>();
	for (const s of selection.series) {
		const person = personOf.get(s.accountId) ?? s.accountId;
		tradesOf.set(person, [...(tradesOf.get(person) ?? []), ...s.trades]);
	}
	const switchOf = new Map<LotTrade, SaleSwitch>();
	for (const trades of tradesOf.values())
		for (const sw of switchesOf(trades)) switchOf.set(sw.sale, sw);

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

			// After the sale: the same shares kept, at today's close.
			const kept = keptSince(
				t.instrumentId,
				t.quantity,
				t.date,
				s.events,
				payouts,
			);
			const keptNow = worthToday(kept.shares, closes, today);
			tally.worthToday = orNull(tally.worthToday, keptNow.worth);
			tally.keptDividends += kept.paid;
			if (
				keptNow.priceDate &&
				(tally.priceDate === null || keptNow.priceDate < tally.priceDate)
			)
				tally.priceDate = keptNow.priceDate;

			// Against what the money bought, followed the same way, and what it left idle.
			const sw = switchOf.get(t);
			for (const slice of sw?.into ?? []) {
				const since = keptSince(
					slice.instrumentId,
					slice.quantity,
					slice.date,
					events,
					payouts,
				);
				const now = worthToday(since.shares, closes, today).worth;
				tally.bought = orNull(
					tally.bought,
					now === null ? null : now + since.paid,
				);
				tally.reinvested += slice.amount;
				tally.into.set(
					slice.instrumentId,
					(tally.into.get(slice.instrumentId) ?? 0) + slice.amount,
				);
			}
			tally.idle += sw ? sw.idle : t.value;
			// And against the same money in the baseline.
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
	return { scope: summary, window, total: soldTotals(scripts), scripts };
}
