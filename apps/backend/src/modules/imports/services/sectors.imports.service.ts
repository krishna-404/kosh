import { db } from "@backend/db/db";
import { openBytes } from "@backend/lib/file_box";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
import { logger } from "@backend/utils/logger.utils";
import { detectStatement } from "@connected-repo/broker-parsers/detect";
import { parseZerodhaHoldings } from "@connected-repo/broker-parsers/zerodha/holdings";
import {
	readStatement,
	UnreadableStatementError,
} from "../lib/statement_reader.imports";

// Which sector a share is in, as a broker's holdings statement says (Zerodha's
// Sector column; Dhan's API names none). Kosh has no other source: a share no
// statement has named stays without one, and the Sectors page says so.

interface Named {
	isin: string | null;
	sector: string | null;
}

/** The statements' sectors by ISIN; the first word for an ISIN wins, so pass the newest first. */
const byIsin = (rows: readonly Named[]): Map<string, string> => {
	const out = new Map<string, string>();
	for (const { isin, sector } of rows)
		if (isin && sector && !out.has(isin)) out.set(isin, sector);
	return out;
};

/** Each named share's sector set: over what it had, or only where it had none. */
const setSectors = async (
	named: Map<string, string>,
	onlyUnknown: boolean,
): Promise<number> => {
	if (named.size === 0) return 0;
	const idOf = await findInstrumentsByIsin([...named.keys()]);
	const bySector = new Map<string, Set<string>>();
	for (const [isin, sector] of named) {
		const id = idOf.get(isin);
		if (!id) continue;
		const ids = bySector.get(sector) ?? new Set<string>();
		ids.add(id);
		bySector.set(sector, ids);
	}
	let set = 0;
	for (const [sector, ids] of bySector)
		set += await db.instruments
			.where({ id: { in: [...ids] } })
			.where(
				onlyUnknown
					? { sector: null }
					: { OR: [{ sector: null }, { sector: { not: sector } }] },
			)
			.update({ sector });
	return set;
};

/** A holdings statement just put in: the sectors it names are the shares' sectors now. */
export async function recordSectors(rows: readonly Named[]): Promise<number> {
	return setSectors(byIsin(rows), false);
}

/** Set once the statements kept from before sectors were read have been read again. */
const FILES_READ_KEY = "instruments.sectors_from_files";

const sectorOfRaw = (raw: Record<string, unknown> | null): string | null =>
	raw && typeof raw.sector === "string" ? raw.sector : null;

/**
 * At server start: every share still without a sector takes the one the
 * newest holdings statement in names for it. A statement put in before
 * sectors were read has no sector in its kept rows, so its file is read
 * again — once, then never again. A share added after the statement that
 * named it (a tradebook uploaded later) gets its sector here too. Never
 * overwrites a sector a share has. Returns how many shares it gave one.
 */
export async function fillSectors(): Promise<number> {
	const rows = await db.rawHoldingsSnapshots
		.unscope("default")
		.where({ isLive: true, isin: { not: null } })
		.order({ asOf: "DESC", createdAt: "DESC" })
		.select("isin", "batchId", "rawRow");
	const named: Named[] = rows.map((r) => ({
		isin: r.isin,
		sector: sectorOfRaw(r.rawRow),
	}));

	const filesRead = await db.settings.where({ key: FILES_READ_KEY }).exists();
	if (!filesRead) {
		// Batches whose kept rows say nothing of sectors: kept before they were read.
		const before = [
			...new Set(
				rows
					.filter((r) => r.rawRow && !("sector" in r.rawRow))
					.map((r) => r.batchId),
			),
		];
		named.push(...(await sectorsInFiles(before)));
		await db.settings
			.create({ key: FILES_READ_KEY, value: true, updatedByUserId: null })
			.onConflict("key")
			.merge(["value", "updatedAt"]);
	}
	return setSectors(byIsin(named), true);
}

/** The sectors a Zerodha holdings file names, read again from the kept file; newest statement first. */
async function sectorsInFiles(batchIds: readonly string[]): Promise<Named[]> {
	if (batchIds.length === 0) return [];
	const batches = await db.importBatches
		.unscope("default")
		.where({
			id: { in: [...batchIds] },
			kind: "holdings",
			broker: "zerodha",
			importFileId: { not: null },
		})
		.order({ spanTo: "DESC", createdAt: "DESC" })
		.select("id", "importFileId");
	const out: Named[] = [];
	for (const batch of batches) {
		if (!batch.importFileId) continue;
		const file = await db.importFiles
			.unscope("default")
			.find(batch.importFileId)
			.select("content", "sealed");
		try {
			const bytes = file.sealed
				? openBytes(file.content)
				: Buffer.from(file.content);
			const sheets = (await readStatement(bytes)).sheets;
			const found = detectStatement(sheets);
			const sheet = sheets.find((s) => s.name === found?.sheet);
			if (found?.kind !== "holdings" || found.broker !== "zerodha" || !sheet)
				continue;
			out.push(...parseZerodhaHoldings(sheet.rows).rows);
		} catch (error) {
			// A file that no longer opens (another key, a broken upload) leaves its shares as they are.
			logger.warn(
				{
					batchId: batch.id,
					unreadable: error instanceof UnreadableStatementError,
				},
				"Holdings file not read again for sectors",
			);
		}
	}
	return out;
}
