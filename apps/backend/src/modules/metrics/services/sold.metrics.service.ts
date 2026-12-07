import { db } from "@backend/db/db";
import {
	closeOn,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import { eventsReaching } from "@connected-repo/corporate-actions/holdings";
import { keptSince } from "@connected-repo/corporate-actions/kept";
import { saleLots } from "@connected-repo/corporate-actions/lots";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import type {
	Sold,
	SoldScript,
} from "@connected-repo/zod-schemas/kosh/sold.zod";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { money } from "./dates.metrics";
import { loadSelection, resolveScope } from "./returns.metrics.service";
import { payoutsFor } from "./series_sources.metrics";
import {
	portfolioGrowthAfter,
	sameMoneyOnSaleDay,
	sum,
} from "./sold_figures.metrics";

// What selling did, judged twice and apart (see `sold.zod.ts`): each sale's
// shares while held, against the same money in the baseline; and since the
// sale, kept instead, against the money from it kept in the portfolio.

const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);
const orNull = <T>(a: T | null, b: T | null, add: (x: T, y: T) => T) =>
	a === null || b === null ? null : add(a, b);
const plus = (x: number, y: number) => x + y;

interface Tally {
	instrumentId: string;
	soldFrom: Map<string, string>;
	sales: number;
	firstSold: string;
	lastSold: string;
	quantity: number;
	soldFor: number;
	// While held. `known` is false once a sale's buys are not all in the statements.
	known: boolean;
	boughtFor: number;
	firstBought: string | null;
	heldDividends: number;
	sameInBaseline: number | null;
	// Since the sale. `worthToday` is null once any part has no price today.
	worthToday: number | null;
	keptDividends: number;
	inPortfolio: number;
	priceDate: string | null;
}

export async function getSold(scopeInput: Scope): Promise<Sold> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const today = selection.today;
	const summary = {
		kind: scope.kind,
		label: scope.label,
		accounts: scope.accountIds.length,
	};
	const soldIds = [
		...new Set(
			selection.series.flatMap((s) =>
				s.trades.filter((t) => t.side === "sell").map((t) => t.instrumentId),
			),
		),
	];
	if (soldIds.length === 0) return empty(summary);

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
	const reached = new Set(soldIds);
	for (const s of selection.series)
		for (const e of eventsReaching(soldIds, s.events))
			if (e.counterpartId) reached.add(e.counterpartId);
	const firstSale = selection.series
		.flatMap((s) =>
			s.trades.filter((t) => t.side === "sell").map((t) => t.date),
		)
		.sort()[0] as string;
	const [payouts, closes, instruments, accounts, benchmarks] =
		await Promise.all([
			payoutsFor([...touched]),
			loadCloses([...reached], firstSale),
			db.instruments
				.where({ id: { in: soldIds } })
				.select("id", "symbolCanonical", "name"),
			db.brokerAccounts
				.where({ id: { in: selection.series.map((s) => s.accountId) } })
				.select("id", "label"),
			loadBenchmarks(),
		]);
	const baseline = benchmarks.closes.get(
		benchmarks.baseline?.instrumentId ?? "",
	);
	const growthAfter = portfolioGrowthAfter(selection);
	const labelOf = new Map(accounts.map((a) => [a.id, a.label]));
	const priceDateOf = (id: string): string | null =>
		closes
			.get(id)
			?.dates.filter((d) => d <= today)
			.pop() ?? null;

	const tallies = new Map<string, Tally>();
	for (const s of selection.series)
		for (const lots of saleLots(s.trades, s.events, payouts)) {
			const t = lots.sale;
			if (t.quantity <= 0) continue;

			// Since the sale: the same shares kept, at today's close.
			const kept = keptSince(
				t.instrumentId,
				t.quantity,
				t.date,
				s.events,
				payouts,
			);
			let worth: number | null = 0;
			let priceDate: string | null = null;
			for (const [id, quantity] of kept.shares) {
				if (quantity <= 1e-9) continue;
				const close = closeOn(closes.get(id), today);
				worth =
					worth === null || close === null ? null : worth + quantity * close;
				const on = priceDateOf(id);
				if (on && (priceDate === null || on < priceDate)) priceDate = on;
			}

			const tally =
				tallies.get(t.instrumentId) ?? fresh(t.instrumentId, t.date);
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
				plus,
			);

			tally.worthToday = orNull(tally.worthToday, worth, plus);
			tally.keptDividends += kept.paid;
			tally.inPortfolio += t.value * growthAfter(t.date);
			if (
				priceDate &&
				(tally.priceDate === null || priceDate < tally.priceDate)
			)
				tally.priceDate = priceDate;
			tallies.set(t.instrumentId, tally);
		}

	const held = new Set<string>();
	for (const s of selection.series)
		for (const [id, quantity] of s.quantities)
			if (quantity > 1e-9) held.add(id);
	const named = new Map(instruments.map((i) => [i.id, i]));
	const scripts = [...tallies.values()]
		.map((x) => script(x, named.get(x.instrumentId), held.has(x.instrumentId)))
		.sort(
			(a, b) =>
				b.lastSold.localeCompare(a.lastSold) || a.name.localeCompare(b.name),
		);
	return { scope: summary, total: totals(scripts), scripts };
}

const fresh = (instrumentId: string, date: string): Tally => ({
	instrumentId,
	soldFrom: new Map(),
	sales: 0,
	firstSold: date,
	lastSold: date,
	quantity: 0,
	soldFor: 0,
	known: true,
	boughtFor: 0,
	firstBought: null,
	heldDividends: 0,
	sameInBaseline: 0,
	worthToday: 0,
	keptDividends: 0,
	inPortfolio: 0,
	priceDate: null,
});

function script(
	x: Tally,
	instrument: { symbolCanonical: string; name: string } | undefined,
	stillHeld: boolean,
): SoldScript {
	const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
	const gain = x.soldFor + x.heldDividends - x.boughtFor;
	const kept = x.worthToday === null ? null : x.worthToday + x.keptDividends;
	return {
		instrumentId: x.instrumentId,
		symbol: instrument?.symbolCanonical ?? "",
		name: instrument?.name ?? "",
		stillHeld,
		soldFrom: [...x.soldFrom].map(([accountId, label]) => ({
			accountId,
			label,
		})),
		sales: x.sales,
		firstSold: x.firstSold,
		lastSold: x.lastSold,
		quantity: trim(x.quantity),
		soldFor: money(x.soldFor),
		held: x.known
			? {
					boughtFor: money(x.boughtFor),
					firstBought: x.firstBought,
					dividends: money(x.heldDividends),
					gain: money(gain),
					change: ratio(gain, x.boughtFor),
					sameInBaseline:
						x.sameInBaseline === null ? null : money(x.sameInBaseline),
					baselineChange:
						x.sameInBaseline === null
							? null
							: ratio(
									x.sameInBaseline + x.heldDividends - x.boughtFor,
									x.boughtFor,
								),
					vsBaseline:
						x.sameInBaseline === null
							? null
							: money(x.soldFor - x.sameInBaseline),
				}
			: null,
		after: {
			worthToday: x.worthToday === null ? null : money(x.worthToday),
			dividends: money(x.keptDividends),
			kept: kept === null ? null : money(kept),
			keptChange: kept === null ? null : ratio(kept - x.soldFor, x.soldFor),
			inPortfolio: money(x.inPortfolio),
			portfolioChange: ratio(x.inPortfolio - x.soldFor, x.soldFor) ?? 0,
			result: kept === null ? null : money(x.inPortfolio - kept),
		},
		priceDate: x.priceDate,
	};
}

function totals(scripts: readonly SoldScript[]): Sold["total"] {
	const add = <T>(list: readonly T[], pick: (x: T) => string | null) =>
		list.reduce((total, x) => total + Number(pick(x) ?? 0), 0);
	const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
	const compared = scripts.filter((x) => x.held?.vsBaseline != null);
	const priced = scripts.filter((x) => x.after.result !== null);
	const held = {
		boughtFor: add(compared, (x) => x.held?.boughtFor ?? null),
		soldFor: add(compared, (x) => x.soldFor),
		dividends: add(compared, (x) => x.held?.dividends ?? null),
		sameInBaseline: add(compared, (x) => x.held?.sameInBaseline ?? null),
	};
	const after = {
		soldFor: add(priced, (x) => x.soldFor),
		kept: add(priced, (x) => x.after.kept),
		inPortfolio: add(priced, (x) => x.after.inPortfolio),
	};
	return {
		soldFor: money(add(scripts, (x) => x.soldFor)),
		held: {
			boughtFor: money(held.boughtFor),
			soldFor: money(held.soldFor),
			dividends: money(held.dividends),
			sameInBaseline: money(held.sameInBaseline),
			vsBaseline: money(add(compared, (x) => x.held?.vsBaseline ?? null)),
			change: ratio(
				held.soldFor + held.dividends - held.boughtFor,
				held.boughtFor,
			),
			baselineChange: ratio(
				held.sameInBaseline + held.dividends - held.boughtFor,
				held.boughtFor,
			),
			ahead: compared.filter((x) => Number(x.held?.vsBaseline) >= 0).length,
			behind: compared.filter((x) => Number(x.held?.vsBaseline) < 0).length,
			unknown: scripts.length - compared.length,
		},
		after: {
			soldFor: money(after.soldFor),
			kept: money(after.kept),
			inPortfolio: money(after.inPortfolio),
			result: money(add(priced, (x) => x.after.result)),
			keptChange: ratio(after.kept - after.soldFor, after.soldFor),
			portfolioChange: ratio(after.inPortfolio - after.soldFor, after.soldFor),
			paidOff: priced.filter((x) => Number(x.after.result) >= 0).length,
			tooSoon: priced.filter((x) => Number(x.after.result) < 0).length,
			unpriced: scripts.length - priced.length,
		},
	};
}

function empty(scope: Sold["scope"]): Sold {
	const zero = money(0);
	return {
		scope,
		total: {
			soldFor: zero,
			held: {
				boughtFor: zero,
				soldFor: zero,
				dividends: zero,
				sameInBaseline: zero,
				vsBaseline: zero,
				change: null,
				baselineChange: null,
				ahead: 0,
				behind: 0,
				unknown: 0,
			},
			after: {
				soldFor: zero,
				kept: zero,
				inPortfolio: zero,
				result: zero,
				keptChange: null,
				portfolioChange: null,
				paidOff: 0,
				tooSoon: 0,
				unpriced: 0,
			},
		},
		scripts: [],
	};
}
