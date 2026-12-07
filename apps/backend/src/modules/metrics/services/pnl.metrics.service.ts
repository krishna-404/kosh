import { db } from "@backend/db/db";
import { closeOn } from "@backend/modules/market-data/services/prices.market.service";
import { sectorOf } from "@backend/modules/sectors/lib/sector_of.sectors";
import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import type { Pnl } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { money } from "./dates.metrics";
import { buildHoldings } from "./holdings.metrics.service";
import {
	addSplits,
	bySector,
	madeOf,
	type OpeningLot,
	otherOf,
	realisedIn,
	type Split,
	splitGain,
} from "./pnl.metrics";
import { getReturns } from "./returns.metrics.service";
import { heldBy } from "./script_worth.metrics";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { describeWindow, windowFor } from "./window.metrics";

// Profit and loss (`money.pnl`): what the money made or lost over the header's
// window, and where — each script's gain from Holdings split into sales,
// dividends and the change in value of what is still held, added up by
// sector, beside interest, charges and F&O. The total is the Overview's own
// (`getReturns`), so the two pages never disagree; what no part names is
// said as `other`.

const NOTHING = 0.005;
const add = (map: Map<string, number>, key: string, amount: number) =>
	map.set(key, (map.get(key) ?? 0) + amount);
const splitMoney = (s: Split) => ({
	made: money(s.made),
	realised: money(s.realised),
	unrealised: money(s.unrealised),
	dividends: money(s.dividends),
});

export async function getPnl(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null,
): Promise<Pnl> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);
	const described = describeWindow(selection, w);
	const { holdings, closes } = await buildHoldings(selection, w, described);
	const returns = await getReturns(scopeInput, period, range);
	const inWindow = (date: string) => date > w.from && date <= w.to;

	const realised = new Map<string, number>();
	const unknownCost = new Set<string>();
	const dividends = new Map<string, number>();
	const charges = new Map<string, number>();
	let chargesIn = 0;
	let chargesApart = 0;
	for (const s of selection.series) {
		// Held when the window starts: bought that day, at the close Holdings starts from.
		const opening: OpeningLot[] = heldBy(s, w.from).map((h) => ({
			instrumentId: h.instrumentId,
			quantity: h.quantity,
			value:
				h.quantity *
				(closeOn(closes.get(h.instrumentId), w.from) ?? h.lastPaid),
		}));
		for (const [id, r] of realisedIn(s.trades, s.events, opening, w)) {
			add(realised, id, r.amount);
			if (r.unmatched) unknownCost.add(id);
		}
		// Income only, as Holdings counts it: a trust's capital paid back is not.
		for (const d of s.dividends)
			if (inWindow(d.date))
				add(dividends, d.instrumentId, d.amount - d.capital);
		// One kind alone has no cash: its charges were paid from money not counted here.
		const fromMoney = s.cash.some((c) => c !== 0);
		for (const c of s.fees) {
			if (!inWindow(c.date)) continue;
			if (fromMoney) chargesIn += c.amount;
			else chargesApart += c.amount;
			for (const [id, amount] of c.shares) add(charges, id, amount);
		}
	}

	// Every script held at some point in the window, sold ones too.
	const inIt = holdings.filter((h) => h.since !== null);
	const shares = inIt.filter((h) => !h.asset).map((h) => h.instrumentId);
	const sectors = new Map(
		(shares.length > 0
			? await db.instruments
					.where({ id: { in: shares } })
					.select("id", "sector", "sectorChosen")
			: []
		).map((i) => [i.id, sectorOf(i)]),
	);
	const rows = inIt.map((h) => {
		const asset = h.asset ?? null;
		return {
			h,
			asset,
			sector: asset ? null : (sectors.get(h.instrumentId) ?? null),
			...splitGain(
				Number(h.gain),
				realised.get(h.instrumentId) ?? 0,
				dividends.get(h.instrumentId) ?? 0,
			),
		};
	});

	const scripts = addSplits(rows);
	const moved = returns.moved;
	const fno = moved.fnoGain === undefined ? null : Number(moved.fnoGain);
	const interest = Number(moved.interest);
	const made = madeOf({
		opening: Number(moved.opening),
		closing: Number(moved.closing),
		putIn: Number(moved.putIn),
		takenOut: Number(moved.takenOut),
		fno: Number(moved.fno ?? 0),
	});

	return {
		scope: returns.scope,
		window: described,
		made: money(made),
		parts: {
			realised: money(scripts.realised),
			unrealised: money(scripts.unrealised),
			dividends: money(scripts.dividends),
			interest: money(interest),
			charges: money(chargesIn),
			fno: fno === null ? null : money(fno),
			other: money(
				otherOf(made, scripts, {
					interest,
					charges: chargesIn,
					fno: fno ?? 0,
				}),
			),
		},
		chargesApart: chargesApart >= NOTHING ? money(chargesApart) : null,
		sectors: bySector(rows.filter((r) => !r.asset)).map((s) => ({
			sector: s.sector,
			scripts: s.scripts,
			...splitMoney(s),
		})),
		scripts: rows
			.filter((r) =>
				[r.made, r.realised, r.dividends].some((n) => Math.abs(n) >= NOTHING),
			)
			.sort((a, b) => a.made - b.made || a.h.name.localeCompare(b.h.name))
			.map((r) => ({
				instrumentId: r.h.instrumentId,
				symbol: r.h.symbol,
				name: r.h.name,
				sector: r.sector,
				assetAccountId: r.asset?.accountId ?? null,
				...splitMoney(r),
				charges: money(charges.get(r.h.instrumentId) ?? 0),
				held: !r.h.sold,
				costKnown: !unknownCost.has(r.h.instrumentId),
			})),
		flags: {
			empty: returns.flags.empty,
			unpricedHoldings: returns.flags.unpricedHoldings,
			pricesLoading: returns.flags.pricesLoading,
		},
	};
}
