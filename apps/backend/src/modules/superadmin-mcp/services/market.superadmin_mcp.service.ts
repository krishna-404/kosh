import { db } from "@backend/db/db";
import { readOnly } from "./read.superadmin_mcp.service";

/** How the market-data sync is doing: its state, what it fetched lately from each source, and what failed. */
export const market = () =>
	readOnly(async () => {
		const [state, sources, recentFailures] = await Promise.all([
			db.marketState.select(
				"id",
				"pricesVersion",
				"lastSyncAt",
				"lastSyncNote",
				"lastSyncOk",
				"syncLeaseUntil",
			),
			db.providerPayloads
				.select("source", {
					files: (q) => q.count(),
					lastFetchedAt: (q) => q.max("fetchedAt"),
					notOk: (q) => q.count("*", { filter: { status: { not: "ok" } } }),
				})
				.group("source")
				.order("source"),
			db.providerPayloads
				.where({ status: { not: "ok" } })
				.select("source", "key", "status", "url", "fetchedAt")
				.order({ fetchedAt: "DESC" })
				.limit(30),
		]);
		return { state, sources, recentFailures };
	});
