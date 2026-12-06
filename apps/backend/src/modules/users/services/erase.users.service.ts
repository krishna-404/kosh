import { db } from "@backend/db/db";
import { bumpLedger } from "@backend/modules/metrics/services/series.metrics.service";

/**
 * Remove accounts and everything recorded against them. The ledger's tables
 * refuse deletes while anything points at a row, so rows go from the leaves
 * in; links from these rows to each other are cleared first. A system step:
 * every query reads past the caller's access (`unscope("default")`).
 */
export async function eraseAccounts(ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	const of = { accountId: { in: ids } };
	const flows = db.cashFlows.unscope("default");
	const links = db.transferLinks
		.unscope("default")
		.whereOneOf({ inAccountId: { in: ids } }, { outAccountId: { in: ids } });
	const flowsHere = flows.where(of).select("id");

	// A transfer can pair a flow here with one in an account that stays.
	const paired = new Set([
		...(await flows
			.where({ accountId: { notIn: ids } })
			.whereOneOf(
				{ transferPairId: { in: flowsHere } },
				{
					id: {
						in: flows
							.where({ ...of, transferPairId: { not: null } })
							.select("transferPairId"),
					},
				},
			)
			.distinct()
			.pluck("accountId")),
		...(await links.select("inAccountId", "outAccountId")).flatMap((l) =>
			[l.inAccountId, l.outAccountId].filter((id) => !ids.includes(id)),
		),
	]);
	const fileIds = await db.importBatches
		.unscope("default")
		.where({ ...of, fileId: { not: null } })
		.distinct()
		.pluck("fileId");

	await links.delete();
	await flows
		.whereOneOf({ transferPairId: { in: flowsHere } }, of)
		.update({ transferPairId: null });
	await db.events
		.unscope("default")
		.where(of)
		.update({ retractsEventId: null, supersededByEventId: null });
	await db.importBatches
		.unscope("default")
		.where(of)
		.update({ supersededByBatchId: null, retractionEventId: null });
	await db.corporateActionApplications.unscope("default").where(of).delete();
	await db.dividends.unscope("default").where(of).delete();
	await db.feePayments.unscope("default").where(of).delete();
	await db.feeArrangements.unscope("default").where(of).delete();
	await db.tradeChargeUnits.unscope("default").where(of).delete();
	await db.trades.unscope("default").where(of).delete();
	await flows.where(of).delete();
	await db.rawTrades.unscope("default").where(of).delete();
	await db.rawLedgerLines.unscope("default").where(of).delete();
	await db.rawHoldingsSnapshots.unscope("default").where(of).delete();
	await db.rawShareCredits.unscope("default").where(of).delete();
	await db.importBatches.unscope("default").where(of).delete();
	await db.events.unscope("default").where(of).delete();
	await db.importFiles.unscope("default").where(of).delete();
	// A broker API link holds sealed credentials: it goes before the account.
	await db.brokerConnections.unscope("default").where(of).delete();
	// Grants, group memberships and account-level corporate actions go with the account (CASCADE).
	await db.brokerAccounts
		.unscope("default")
		.where({ id: { in: ids } })
		.delete();
	const files = fileIds.filter((id): id is string => id !== null);
	if (files.length > 0)
		await db.files
			.unscope("default")
			.where({ id: { in: files } })
			.whereNotExists(
				db.importBatches.unscope("default"),
				"import_batches.fileId",
				"files.id",
			)
			.delete();
	for (const accountId of paired) await bumpLedger(accountId);
}
