import { db } from "@backend/db/db";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import type { SectorShare } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { ORPCError } from "@orpc/server";

// Kosh's team's desk: a share's sector set by hand, over the broker's.
// Callers are superadmins (the router's gate). A change is announced as
// `prices`, so open screens read every figure again.

const LIMIT = 12;

const shareOf = (i: {
	id: string;
	symbolCanonical: string;
	name: string;
	isin: string | null;
	sector: string | null;
	sectorChosen: string | null;
}): SectorShare => ({
	instrumentId: i.id,
	symbol: i.symbolCanonical,
	name: i.name,
	isin: i.isin,
	brokerSector: i.sector,
	chosenSector: i.sectorChosen,
});

/** Shares by name, symbol or ISIN, with the broker's sector and any chosen one. */
export async function searchSectorShares(text: string): Promise<SectorShare[]> {
	const found = await db.instruments
		.where({ slug: null })
		.whereOneOf(
			{ name: { contains: text } },
			{ symbolCanonical: { contains: text } },
			{ isin: text.toUpperCase() },
		)
		.order({ name: "ASC" })
		.limit(LIMIT)
		.select("id", "symbolCanonical", "name", "isin", "sector", "sectorChosen");
	return found.map(shareOf);
}

/** Put a share in a sector by hand; null goes back to the broker's sector. */
export async function setShareSector(
	instrumentId: string,
	sector: string | null,
	userId: string,
): Promise<SectorShare> {
	const changed = await db.instruments
		.where({ id: instrumentId, slug: null })
		.update(
			sector === null
				? {
						sectorChosen: null,
						sectorChosenByUserId: null,
						sectorChosenAt: null,
					}
				: {
						sectorChosen: sector,
						sectorChosenByUserId: userId,
						sectorChosenAt: Date.now(),
					},
		);
	if (changed === 0)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "No such share.",
		});
	announceQuietly({ type: "prices" });
	return shareOf(
		await db.instruments
			.find(instrumentId)
			.select(
				"id",
				"symbolCanonical",
				"name",
				"isin",
				"sector",
				"sectorChosen",
			),
	);
}
