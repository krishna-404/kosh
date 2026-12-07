import { db } from "@backend/db/db";
import type { Feeds } from "@connected-repo/zod-schemas/kosh/feeds.zod";
import { heldWithoutPrices } from "./digest.team.service";
import { sourceName } from "./health.team.service";

// The team's view of every outside source and scheduled job (ADR-027), the
// same things the daily list watches, all at once and whether or not they
// fail: failing first, then by name.

const kindOf = (source: string): Feeds["sources"][number]["kind"] =>
	source.startsWith("job:")
		? "job"
		: source.startsWith("broker:")
			? "broker"
			: "source";

const newestBar = (source: string) =>
	db.priceBars.where({ source }).max("barDate");

export async function getFeeds(today: string): Promise<Feeds> {
	const rows = await db.sourceHealth.select(
		"source",
		"ok",
		"failures",
		"lastError",
		"lastCheckedAt",
		"lastOkAt",
		"failingSince",
	);
	const sources = rows
		.map((r) => ({ ...r, name: sourceName(r.source), kind: kindOf(r.source) }))
		.sort((a, b) =>
			a.ok === b.ok ? a.name.localeCompare(b.name) : a.ok ? 1 : -1,
		);
	const bseInUse = await db.instruments
		.where({ priceSource: "bse", trackedSince: { not: null } })
		.exists();
	return {
		sources,
		prices: {
			nseThrough: (await newestBar("nse")) ?? null,
			bseInUse,
			bseThrough: (await newestBar("bse")) ?? null,
			fundsThrough: (await newestBar("amfi")) ?? null,
		},
		unpriced: await heldWithoutPrices(),
		actionsToDecide: await db.corporateActions
			.where({ state: "review", exDate: { lte: today } })
			.count(),
	};
}
