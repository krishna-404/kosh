import { db } from "@backend/db/db";
import { type Stretch, subtractStretches } from "../lib/stretches.imports";

// Which days an account's live statements cover, by kind: each file's
// stated period (its title) and the span of its lines. A broker connection
// that has synced without a break adds the days it read, lines or none.

type CoveredKind = "ledger" | "tradebook" | "tax_pnl";

type Coverage = Record<CoveredKind, Stretch[]>;

const stretchOf = (from: string | null, to: string | null): Stretch | null =>
	from && to && from <= to ? { from, to } : null;

/** The stretches each kind of statement covers. Reads past the access scope: the caller has checked. */
export async function loadCoverage(accountId: string): Promise<Coverage> {
	const batches = await db.importBatches
		.unscope("default")
		.where({
			accountId,
			status: "applied",
			kind: { in: ["ledger", "tradebook", "tax_pnl"] },
		})
		.select("kind", "spanFrom", "spanTo", "coversFrom", "coversTo");
	const coverage: Coverage = { ledger: [], tradebook: [], tax_pnl: [] };
	for (const b of batches) {
		const kind = b.kind as CoveredKind;
		const stated = stretchOf(b.coversFrom, b.coversTo);
		const lines = stretchOf(b.spanFrom, b.spanTo);
		if (stated) coverage[kind].push(stated);
		// A Tax P&L's span is its year: no lines of its own to add.
		if (lines && kind !== "tax_pnl") coverage[kind].push(lines);
	}

	// A connection reads every day from its first sync to the last one in full.
	const connection = await db.brokerConnections
		.unscope("default")
		.where({ accountId })
		.select("syncedThrough")
		.takeOptional();
	const firstRead = batches
		.filter((b) => b.kind !== "tax_pnl" && b.coversFrom)
		.map((b) => b.coversFrom as string)
		.sort()[0];
	const synced = connection?.syncedThrough
		? stretchOf(firstRead ?? null, connection.syncedThrough)
		: null;
	if (synced) {
		coverage.ledger.push(synced);
		coverage.tradebook.push(synced);
	}
	return coverage;
}

/**
 * Whether a file's stated period covers days no live statement of its kind
 * covers yet: then a file with no new lines still says something — that
 * nothing happened in those days.
 */
export async function addsCoverage(
	accountId: string,
	kind: CoveredKind,
	covers: Stretch,
): Promise<boolean> {
	const coverage = await loadCoverage(accountId);
	return subtractStretches(covers, coverage[kind]).length > 0;
}

/** The ids of an account's live Tax P&Ls: their sales stand in for missing tradebooks. */
export async function taxPnlBatchIds(accountId: string): Promise<string[]> {
	return db.importBatches
		.unscope("default")
		.where({ accountId, status: "applied", kind: "tax_pnl" })
		.pluck("id");
}
