import { db } from "@backend/db/db";
import {
	fundInstrument,
	searchFunds,
} from "@backend/modules/market-data/services/funds.market.service";
import {
	addDays,
	todayInIndia,
} from "@backend/modules/metrics/services/dates.metrics";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import type {
	IndexChoice,
	SectorList,
} from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { ORPCError } from "@orpc/server";
import { sectorOf } from "../lib/sector_of.sectors";
import { indicesFor, tradedSectors } from "./indices.sectors.service";

// Kosh's team's desk for sectors: what each sector is compared with (a
// share's sector set by hand is `shares.sectors.service.ts`). Callers are
// superadmins (the router's gate). A change is announced as `prices`, so
// open screens read every figure again.

const LIMIT = 12;

/** Every sector a share is in or a choice names, with its yardstick and how many traded shares it holds. */
export async function listSectors(): Promise<SectorList> {
	const [instruments, rows, traded] = await Promise.all([
		db.instruments
			.whereOneOf({ sector: { not: null } }, { sectorChosen: { not: null } })
			.select("id", "sector", "sectorChosen"),
		db.sectorIndices.select(
			"sector",
			"instrumentId",
			"setByUserId",
			"updatedAt",
		),
		db.trades
			.unscope("default")
			.where({ isLive: true })
			.distinct()
			.pluck("instrumentId"),
	]);
	const tradedIds = new Set(traded);
	const shares = new Map<string, number>();
	for (const i of instruments) {
		const sector = sectorOf(i);
		if (!sector) continue;
		shares.set(
			sector,
			(shares.get(sector) ?? 0) + (tradedIds.has(i.id) ? 1 : 0),
		);
	}
	for (const r of rows) if (!shares.has(r.sector)) shares.set(r.sector, 0);
	const names = [...shares.keys()].sort((a, b) => a.localeCompare(b));
	const indices = await indicesFor(names);
	const byRow = new Map(rows.map((r) => [r.sector, r]));
	const setters = new Map(
		(
			await db.users
				.where({
					id: {
						in: rows.flatMap((r) => (r.setByUserId ? [r.setByUserId] : [])),
					},
				})
				.select("id", "email")
		).map((u) => [u.id, u.email]),
	);
	return {
		sectors: names.map((sector) => {
			const row = byRow.get(sector);
			return {
				sector,
				index: indices.get(sector) ?? null,
				source: !row
					? "none"
					: row.instrumentId === null
						? "cleared"
						: row.setByUserId
							? "chosen"
							: "default",
				setBy: row?.setByUserId ? (setters.get(row.setByUserId) ?? null) : null,
				setAt: row?.setByUserId ? row.updatedAt : null,
				shares: shares.get(sector) ?? 0,
			};
		}),
	};
}

/** Funds and shares Kosh prices, and funds from AMFI's list, for the letters typed. */
export async function searchIndexChoices(text: string): Promise<IndexChoice[]> {
	const priced = await db.instruments
		.where({ priceSource: { not: null } })
		.whereOneOf(
			{ name: { contains: text } },
			{ symbolCanonical: { contains: text } },
		)
		.order({ name: "ASC" })
		.limit(LIMIT)
		.select("id", "name", "amfiCode");
	const out: IndexChoice[] = priced.map((i) => ({
		pick: { kind: "instrument", id: i.id },
		name: i.name,
	}));
	const known = new Set(priced.map((i) => i.amfiCode));
	for (const f of await searchFunds(text, LIMIT))
		if (!known.has(f.code))
			out.push({ pick: { kind: "fund", code: f.code }, name: f.name });
	return out;
}

/**
 * Compare a sector with this instrument or AMFI fund (made an instrument
 * Kosh prices, tracked from a week before the sector's first buy), or with
 * nothing. Kosh's default never comes back over it.
 */
export async function setSectorIndex(
	sector: string,
	pick:
		| { kind: "instrument"; id: string }
		| { kind: "fund"; code: string }
		| null,
	userId: string,
): Promise<void> {
	let instrumentId: string | null = null;
	if (pick?.kind === "instrument") {
		const found = await db.instruments
			.where({ id: pick.id, priceSource: { not: null } })
			.select("id")
			.takeOptional();
		if (!found)
			throw new ORPCError("NOT_FOUND", {
				status: 404,
				message: "Kosh doesn’t price that.",
			});
		instrumentId = found.id;
	} else if (pick?.kind === "fund") {
		const since = (await tradedSectors()).get(sector) ?? todayInIndia();
		instrumentId = await fundInstrument(pick.code, addDays(since, -7));
		if (!instrumentId)
			throw new ORPCError("NOT_FOUND", {
				status: 404,
				message: "AMFI’s list has no such fund.",
			});
	}
	await db.sectorIndices
		.create({ sector, instrumentId, indexName: null, setByUserId: userId })
		.onConflict("sector")
		.merge(["instrumentId", "indexName", "setByUserId", "updatedAt"]);
	announceQuietly({ type: "prices" });
}
