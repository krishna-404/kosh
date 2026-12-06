import { db } from "@backend/db/db";
import {
	closeOn,
	loadCloses,
} from "@backend/modules/market-data/services/prices.market.service";
import { eventsReaching } from "@connected-repo/corporate-actions/holdings";
import { keptSince } from "@connected-repo/corporate-actions/kept";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import type {
	Sold,
	SoldScript,
} from "@connected-repo/zod-schemas/kosh/sold.zod";
import { money } from "./dates.metrics";
import { loadSelection, resolveScope } from "./returns.metrics.service";
import { payoutsFor } from "./series_sources.metrics";

// What selling did: every sale set against the same shares kept instead —
// followed through the splits, bonuses and mergers since, valued at today's
// close, with the dividends they would have been paid. What the money from
// a sale went on to do is in the rest of the holdings, not here.

const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);

interface Tally {
	instrumentId: string;
	soldFrom: Map<string, string>;
	sales: number;
	firstSold: string;
	lastSold: string;
	quantity: number;
	soldFor: number;
	/** Null once any part has no price today. */
	worthToday: number | null;
	dividends: number;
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

	const sales = selection.series.flatMap((s) =>
		s.trades
			.filter((t) => t.side === "sell" && t.quantity > 0)
			.map((t) => ({ t, s })),
	);
	if (sales.length === 0)
		return {
			scope: summary,
			total: {
				soldFor: money(0),
				worthToday: money(0),
				dividends: money(0),
				result: money(0),
				saved: 0,
				cost: 0,
				unpriced: 0,
			},
			scripts: [],
		};

	// The shares sold, and every company they led to through a merger or demerger.
	const soldIds = [...new Set(sales.map(({ t }) => t.instrumentId))];
	const reached = new Set(soldIds);
	for (const s of selection.series)
		for (const e of eventsReaching(soldIds, s.events))
			if (e.counterpartId) reached.add(e.counterpartId);
	const firstSale = sales.map(({ t }) => t.date).sort()[0] as string;
	const [payouts, closes, instruments, accounts] = await Promise.all([
		payoutsFor([...reached]),
		loadCloses([...reached], firstSale),
		db.instruments
			.where({ id: { in: soldIds } })
			.select("id", "symbolCanonical", "name"),
		db.brokerAccounts
			.where({ id: { in: selection.series.map((s) => s.accountId) } })
			.select("id", "label"),
	]);
	const labelOf = new Map(accounts.map((a) => [a.id, a.label]));
	const priceDateOf = (id: string): string | null => {
		const series = closes.get(id);
		return series?.dates.filter((d) => d <= today).pop() ?? null;
	};

	const tallies = new Map<string, Tally>();
	for (const { t, s } of sales) {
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
			if (close === null || worth === null) {
				worth = null;
				continue;
			}
			worth += quantity * close;
			const on = priceDateOf(id);
			if (on && (priceDate === null || on < priceDate)) priceDate = on;
		}

		const tally = tallies.get(t.instrumentId) ?? {
			instrumentId: t.instrumentId,
			soldFrom: new Map<string, string>(),
			sales: 0,
			firstSold: t.date,
			lastSold: t.date,
			quantity: 0,
			soldFor: 0,
			worthToday: 0,
			dividends: 0,
			priceDate: null,
		};
		tally.soldFrom.set(s.accountId, labelOf.get(s.accountId) ?? "An account");
		tally.sales += 1;
		if (t.date < tally.firstSold) tally.firstSold = t.date;
		if (t.date > tally.lastSold) tally.lastSold = t.date;
		tally.quantity += t.quantity;
		tally.soldFor += t.value;
		tally.worthToday =
			tally.worthToday === null || worth === null
				? null
				: tally.worthToday + worth;
		tally.dividends += kept.paid;
		if (priceDate && (tally.priceDate === null || priceDate < tally.priceDate))
			tally.priceDate = priceDate;
		tallies.set(t.instrumentId, tally);
	}

	const held = new Set<string>();
	for (const s of selection.series)
		for (const [id, quantity] of s.quantities)
			if (quantity > 1e-9) held.add(id);
	const named = new Map(instruments.map((i) => [i.id, i]));

	const scripts: SoldScript[] = [...tallies.values()].map((x) => {
		const keptCame = x.worthToday === null ? null : x.worthToday + x.dividends;
		const instrument = named.get(x.instrumentId);
		return {
			instrumentId: x.instrumentId,
			symbol: instrument?.symbolCanonical ?? "",
			name: instrument?.name ?? "",
			stillHeld: held.has(x.instrumentId),
			soldFrom: [...x.soldFrom].map(([accountId, label]) => ({
				accountId,
				label,
			})),
			sales: x.sales,
			firstSold: x.firstSold,
			lastSold: x.lastSold,
			quantity: trim(x.quantity),
			soldFor: money(x.soldFor),
			worthToday: x.worthToday === null ? null : money(x.worthToday),
			dividends: money(x.dividends),
			result: keptCame === null ? null : money(x.soldFor - keptCame),
			sinceSold:
				keptCame === null || x.soldFor <= 0 ? null : keptCame / x.soldFor - 1,
			priceDate: x.priceDate,
		};
	});
	scripts.sort(
		(a, b) =>
			Math.abs(Number(b.result ?? 0)) - Math.abs(Number(a.result ?? 0)) ||
			a.name.localeCompare(b.name),
	);

	const priced = scripts.filter((x) => x.result !== null);
	const sum = (pick: (x: SoldScript) => string | null) =>
		priced.reduce((total, x) => total + Number(pick(x) ?? 0), 0);
	return {
		scope: summary,
		total: {
			soldFor: money(sum((x) => x.soldFor)),
			worthToday: money(sum((x) => x.worthToday)),
			dividends: money(sum((x) => x.dividends)),
			result: money(sum((x) => x.result)),
			saved: priced.filter((x) => Number(x.result) >= 0).length,
			cost: priced.filter((x) => Number(x.result) < 0).length,
			unpriced: scripts.length - priced.length,
		},
		scripts,
	};
}
