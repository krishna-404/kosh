import { db } from "@backend/db/db";
import {
	fundInstrument,
	fundsNamed,
	trackSince,
} from "@backend/modules/market-data/services/funds.market.service";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import type { SectorIndex } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { defaultFundFor, pickFund } from "../lib/sector_funds.sectors";
import { sectorOf } from "../lib/sector_of.sectors";

// What each sector is compared with (`sector_indices`): Kosh's default found
// in AMFI's list, or a superadmin's choice; priced like any fund, tracked
// while anyone has traded a share in the sector.

/** Every sector of a share anyone has traded, with the first day one was bought. */
export async function tradedSectors(): Promise<Map<string, string>> {
	const traded = await db.trades
		.unscope("default")
		.where({ isLive: true })
		.select("instrumentId", { since: (q) => q.min("tradeDate") })
		.group("instrumentId");
	const sinceOf = new Map(traded.map((t) => [t.instrumentId, t.since]));
	if (sinceOf.size === 0) return new Map();
	const instruments = await db.instruments
		.where({ id: { in: [...sinceOf.keys()] } })
		.whereOneOf({ sector: { not: null } }, { sectorChosen: { not: null } })
		.select("id", "sector", "sectorChosen");
	const out = new Map<string, string>();
	for (const i of instruments) {
		const sector = sectorOf(i);
		const since = sinceOf.get(i.id);
		if (!sector || !since) continue;
		const known = out.get(sector);
		if (!known || since < known) out.set(sector, since);
	}
	return out;
}

/**
 * At the market sync: a traded sector with no row yet gets Kosh's default,
 * when it has one and AMFI's list carries a fund for it; every sector's fund
 * is tracked from a week before its first buy. A sector a superadmin cleared
 * keeps no comparison. AMFI's list is read through `schemesNamed`. Returns
 * how many sectors it gave a fund.
 */
export async function keepSectorIndices(
	schemesNamed: typeof fundsNamed = fundsNamed,
): Promise<number> {
	const sectors = await tradedSectors();
	if (sectors.size === 0) return 0;
	const rows = new Map(
		(
			await db.sectorIndices
				.where({ sector: { in: [...sectors.keys()] } })
				.select("sector", "instrumentId")
		).map((r) => [r.sector, r.instrumentId]),
	);
	let added = 0;
	for (const [sector, since] of sectors) {
		const from = addDays(since, -7);
		if (rows.has(sector)) {
			const id = rows.get(sector);
			if (id) await trackSince(id, from);
			continue;
		}
		const fund = defaultFundFor(sector);
		if (!fund) continue;
		const schemes = await schemesNamed(fund.has);
		const scheme = schemes && pickFund(fund, schemes);
		if (!scheme) continue;
		const instrumentId = await fundInstrument(scheme.code, from);
		if (!instrumentId) continue;
		await db.sectorIndices
			.create({ sector, instrumentId, indexName: fund.index })
			.onConflictDoNothing();
		added++;
	}
	return added;
}

/** What each of these sectors is compared with; a sector with none is absent. */
export async function indicesFor(
	sectors: readonly string[],
): Promise<Map<string, SectorIndex>> {
	const out = new Map<string, SectorIndex>();
	if (sectors.length === 0) return out;
	const rows = await db.sectorIndices
		.where({ sector: { in: [...sectors] }, instrumentId: { not: null } })
		.select("sector", "instrumentId", "indexName");
	const ids = rows.flatMap((r) => (r.instrumentId ? [r.instrumentId] : []));
	if (ids.length === 0) return out;
	const instruments = new Map(
		(
			await db.instruments
				.where({ id: { in: ids } })
				.select("id", "name", "pricedThrough")
		).map((i) => [i.id, i]),
	);
	for (const r of rows) {
		const i = r.instrumentId ? instruments.get(r.instrumentId) : undefined;
		if (!i) continue;
		out.set(r.sector, {
			instrumentId: i.id,
			name: r.indexName ?? i.name,
			through: r.indexName ? i.name : null,
			pricedThrough: i.pricedThrough,
		});
	}
	return out;
}
