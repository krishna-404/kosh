import { db } from "@backend/db/db";
import { todayInIndia } from "@backend/modules/metrics/services/dates.metrics";
import type { Plan } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { planHistory } from "../lib/plan.imports";
import { loadCoverage, taxPnlBatchIds } from "./coverage.imports.service";

// The facts "what Kosh still needs" is worked out from, loaded for one
// account: what each kind of statement covers, the days the ledger shows
// shares or F&O being paid for, and the sales a Tax P&L stands in for.

interface LedgerFacts {
	firstLine: string | null;
	lastLine: string | null;
	openingSettled: boolean;
	gaps: { after: string; before: string }[];
}

export async function planFor(
	accountId: string,
	ledger: LedgerFacts,
): Promise<Plan> {
	const coverage = await loadCoverage(accountId);
	const taxIds = await taxPnlBatchIds(accountId);
	const flows = await db.cashFlows
		.where({
			accountId,
			isLive: true,
			classification: { in: ["trade_settlement", "fno"] },
		})
		.select("flowDate", "classification");
	// Days with a trade from a tradebook (not a Tax P&L's sale, not a buyback recorded by hand).
	const tradeDays = await db.rawTrades
		.where({ accountId, isLive: true })
		.whereExists(
			db.importBatches.where({ kind: "tradebook" }),
			"import_batches.id",
			"raw_trades.batchId",
		)
		.pluck("tradeDate");
	const taxPnlSales =
		taxIds.length > 0
			? await db.trades
					.where({
						accountId,
						isLive: true,
						rawTradeId: {
							in: db.rawTrades.where({ batchId: { in: taxIds } }).select("id"),
						},
					})
					.pluck("tradeDate")
			: [];
	const holdingsDays = await db.rawHoldingsSnapshots
		.where({ accountId, isLive: true })
		.distinct()
		.pluck("asOf");

	return planHistory({
		today: todayInIndia(),
		ledger: { cover: coverage.ledger, ...ledger },
		tradebook: { cover: coverage.tradebook, tradeDays },
		settlements: flows
			.filter((f) => f.classification === "trade_settlement")
			.map((f) => f.flowDate),
		fnoDays: flows
			.filter((f) => f.classification === "fno")
			.map((f) => f.flowDate),
		taxPnl: coverage.tax_pnl,
		taxPnlSales,
		otherDays: holdingsDays,
		hasHoldings: holdingsDays.length > 0,
	});
}
