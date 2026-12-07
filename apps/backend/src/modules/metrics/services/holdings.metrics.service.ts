import { db } from "@backend/db/db";
import {
	type CloseSeries,
	closeOn,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import { costShares } from "@connected-repo/corporate-actions/holdings";
import type {
	DateRange,
	FiguresWindow,
	Holding,
	Holdings,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { assetClassOf } from "./asset_class.metrics";
import { assetHoldings } from "./asset_holdings.metrics";
import { loadBenchmarks } from "./benchmarks.metrics.service";
import { addDays, money } from "./dates.metrics";
import { pricesLoading } from "./returns.metrics.service";
import { type ScriptMoney, windowFigures } from "./script_window.metrics";
import { heldOn, worthOn } from "./script_worth.metrics";
import {
	loadSelection,
	resolveScope,
	type Selection,
} from "./selection.metrics.service";
import type { DatedAmount, TradePoint } from "./series.types.metrics";
import { describeWindow, type Window, windowFor } from "./window.metrics";

// Share by share: what each holding is worth, what it returned over the
// header's window, and what the same money would have done in the person's
// baseline (NIFTY 50 unless they chose another) on the same dates — so it is
// plain which holdings carried the selection and which held it back.

const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);

interface Built {
	holdings: Holding[];
	closes: Map<string, CloseSeries>;
	/** The main baseline's closes, every script was set against. */
	baselineCloses: CloseSeries | undefined;
	labels: Map<
		string,
		{ label: string; broker: Holding["heldIn"][number]["broker"] }
	>;
}

/**
 * Each trade's money, per share it ended up in. Usually the share traded;
 * after a merger, the company it became; after a demerger, split between
 * the two by the share of cost that moved. So a merged holding keeps what
 * was paid for it, and when.
 */
function tradesByShare(
	selection: Selection,
): Map<string, Map<string, TradePoint[]>> {
	const out = new Map<string, Map<string, TradePoint[]>>();
	for (const s of selection.series)
		for (const t of s.trades)
			for (const [instrumentId, fraction] of costShares(
				t.instrumentId,
				t.date,
				s.events,
			)) {
				if (fraction <= 1e-12) continue;
				const byAccount =
					out.get(instrumentId) ?? new Map<string, TradePoint[]>();
				const list = byAccount.get(s.accountId) ?? [];
				// The trade keeps its own share's id: only its money moves.
				list.push(fraction === 1 ? t : { ...t, value: t.value * fraction });
				byAccount.set(s.accountId, list);
				out.set(instrumentId, byAccount);
			}
	return out;
}

/**
 * Every script the selection has traded, its value today and its figures
 * over `w`: its value at the window's start as money put in that day, the
 * trades and dividends inside it, its value at the window's end as money
 * taken out.
 */
export async function buildHoldings(
	selection: Selection,
	w: Window,
	described: FiguresWindow,
): Promise<Built> {
	if (selection.start === null)
		return {
			holdings: [],
			closes: new Map(),
			baselineCloses: undefined,
			labels: new Map(),
		};
	const today = selection.today;
	const flowsTo = tradesByShare(selection);
	const atStart = heldOn(selection, w.from);
	// Days picked in the past end before today: the value they end on is that day's.
	const atEnd = w.to < today ? heldOn(selection, w.to) : [];
	const ids = [
		...new Set([
			...flowsTo.keys(),
			...selection.series.flatMap((s) => [...s.quantities.keys()]),
		]),
	];

	const instruments =
		ids.length === 0
			? []
			: await db.instruments
					.where({ id: { in: ids } })
					.select("id", "symbolCanonical", "name", "isin", "kind");
	const priced = new Set([
		...ids,
		...[...atStart, ...atEnd].map((h) => h.instrumentId),
	]);
	const closes = await loadCloses([...priced], addDays(selection.start, -14));
	const { closes: benchmarkCloses, baseline } = await loadBenchmarks();
	const baselineCloses = benchmarkCloses.get(baseline?.instrumentId ?? "");
	const accounts = await db.brokerAccounts
		.where({ id: { in: selection.series.map((s) => s.accountId) } })
		.select("id", "label", "broker");
	const labels = new Map(
		accounts.map((a) => [a.id, { label: a.label, broker: a.broker }]),
	);
	const opening = worthOn(atStart, w.from, closes);
	const ending = worthOn(atEnd, w.to, closes);
	const inWindow = (date: string) => date > w.from && date <= w.to;

	const holdings: Holding[] = [];
	for (const instrument of instruments) {
		const series = closes.get(instrument.id);
		const market = closeOn(series, today);
		const priceDate =
			series && market !== null
				? (series.dates.filter((d) => d <= today).pop() ?? null)
				: null;

		let quantity = 0;
		let lastTradePrice = 0;
		const m: ScriptMoney = {
			opening: opening.get(instrument.id) ?? 0,
			flows: [],
			closing: 0,
			bought: 0,
			sold: 0,
			received: 0, // dividends: income only
			capitalBack: 0, // a trust's capital paid back: lowers what was invested
		};
		const flows: DatedAmount[] = [];
		const heldIn: Holding["heldIn"] = [];
		for (const s of selection.series) {
			const mine = flowsTo.get(instrument.id)?.get(s.accountId) ?? [];
			if (mine.length === 0 && !s.quantities.has(instrument.id)) continue;
			for (const t of mine) {
				// Money carried from another company says nothing about this one's price.
				if (t.instrumentId === instrument.id) lastTradePrice = t.price;
				if (!inWindow(t.date)) continue;
				if (t.side === "buy") m.bought += t.value;
				else m.sold += t.value;
				flows.push({
					date: t.date,
					amount: t.side === "buy" ? t.value : -t.value,
				});
			}
			// A dividend is money this share handed back; the same money comes out of the baseline that day.
			for (const d of s.dividends) {
				if (d.instrumentId !== instrument.id || !inWindow(d.date)) continue;
				m.received += d.amount - d.capital;
				m.capitalBack += d.capital;
				flows.push({ date: d.date, amount: -d.amount });
			}
			const held = s.quantities.get(instrument.id) ?? 0;
			quantity += held;
			if (held > 0) {
				const account = labels.get(s.accountId);
				heldIn.push({
					accountId: s.accountId,
					label: account?.label ?? "An account",
					broker: account?.broker ?? "manual",
					quantity: trim(held),
					value: money(held * (market ?? lastTradePrice)),
					since: mine[0]?.date ?? today,
				});
			}
		}

		const price = market ?? lastTradePrice;
		const value = quantity * price;
		m.flows = flows.sort((a, b) => a.date.localeCompare(b.date));
		m.closing = w.to < today ? (ending.get(instrument.id) ?? 0) : value;

		holdings.push({
			instrumentId: instrument.id,
			symbol: instrument.symbolCanonical,
			name: instrument.name,
			isin: instrument.isin,
			assetClass: assetClassOf(
				instrument.kind,
				instrument.name,
				instrument.symbolCanonical,
			),
			quantity: trim(quantity),
			price: market === null ? null : String(market),
			priceDate,
			value: money(value),
			weight: 0,
			...windowFigures(m, w, described, baselineCloses),
			heldIn,
			sold: quantity <= 1e-9,
		});
	}

	holdings.push(
		...assetHoldings(selection, labels, baselineCloses, w, described),
	);

	const total = holdings.reduce((sum, h) => sum + Number(h.value), 0);
	for (const h of holdings) h.weight = total > 0 ? Number(h.value) / total : 0;
	holdings.sort(
		(a, b) =>
			Number(b.value) - Number(a.value) || a.symbol.localeCompare(b.symbol),
	);
	return { holdings, closes, baselineCloses, labels };
}

export async function getHoldings(
	scopeInput: Scope,
	includeSold: boolean,
	period: Period,
	range: DateRange | null,
): Promise<Holdings> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);
	const described = describeWindow(selection, w);
	const { holdings } = await buildHoldings(selection, w, described);
	const held = holdings.filter((h) => !h.sold);
	const total = held.reduce((sum, h) => sum + Number(h.value), 0);

	const classes = new Map<Holding["assetClass"], number>();
	for (const h of held)
		classes.set(
			h.assetClass,
			(classes.get(h.assetClass) ?? 0) + Number(h.value),
		);
	const judged = held.filter((h) => h.effect !== null);

	return {
		scope: {
			kind: scope.kind,
			label: scope.label,
			accounts: scope.accountIds.length,
		},
		pricesAsOf:
			held
				.map((h) => h.priceDate)
				.filter((d): d is string => d !== null)
				.sort()
				.pop() ?? null,
		total: money(total),
		byClass: [...classes]
			.map(([assetClass, value]) => ({
				assetClass,
				value: money(value),
				weight: total > 0 ? value / total : 0,
			}))
			.sort((a, b) => Number(b.value) - Number(a.value)),
		// What is no longer held is listed only when it was held at some point in the window.
		holdings: includeSold
			? holdings.filter((h) => !h.sold || h.since !== null)
			: held,
		ahead: judged.filter((h) => Number(h.effect) >= 0).length,
		behind: judged.filter((h) => Number(h.effect) < 0).length,
		window: described,
		flags: {
			empty: selection.start === null,
			unpricedHoldings: held.filter((h) => h.price === null && !h.asset).length,
			pricesLoading: await pricesLoading(
				selection.series.flatMap((x) => x.unpriced),
			),
		},
	};
}
