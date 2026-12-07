import { db } from "@backend/db/db";
import { onLedgerChanged } from "@backend/modules/metrics/services/ledger_changed";
import { isLedgerLine } from "@connected-repo/broker-parsers/ledger-classifiers";
import { ledgerRuleFor } from "../lib/ledger_rules.imports";
import {
	type ClassifiedLine,
	recordClassified,
} from "./ledger.imports.service";

// Ledger lines Kosh asked about, read again by the rules as they are now. A
// rule learnt after a line came in (a broker's new wording) would otherwise
// leave that line a question for good: only new uploads meet new rules. A
// line someone has answered is never touched — it has its cash flow.

/** Every waiting ledger line a broker's rule is now sure of, counted as that. How many. */
export async function classifyAgain(): Promise<number> {
	const waiting = await db.rawLedgerLines
		.unscope("default")
		.where({ isLive: true })
		.whereNotExists(
			db.cashFlows.unscope("default").where({ isLive: true }),
			"cash_flows.sourceLedgerLineId",
			"raw_ledger_lines.id",
		)
		.select("id", "accountId", "batchId", "rawRow");
	if (waiting.length === 0) return 0;

	const brokers = new Map(
		(
			await db.brokerAccounts
				.unscope("default")
				.where({ id: { in: [...new Set(waiting.map((l) => l.accountId))] } })
				.select("id", "broker")
		).map((a) => [a.id, a.broker]),
	);

	// By account, then by upload: each upload's lines go in with its batch.
	const found = new Map<string, Map<string, ClassifiedLine[]>>();
	for (const stored of waiting) {
		const rule = ledgerRuleFor(brokers.get(stored.accountId) ?? "");
		const row = stored.rawRow;
		if (!rule || !row || !isLedgerLine(row)) continue;
		const read = rule(row);
		if (read.classification === null) continue;
		const batches = found.get(stored.accountId) ?? new Map();
		found.set(stored.accountId, batches);
		const lines = batches.get(stored.batchId) ?? [];
		batches.set(stored.batchId, lines);
		lines.push({
			rawId: stored.id,
			line: row,
			classification: read.classification,
			rule: read.rule,
		});
	}

	let counted = 0;
	for (const [accountId, batches] of found)
		await db.$transaction(async () => {
			for (const [batchId, lines] of batches) {
				await recordClassified(accountId, batchId, lines);
				counted += lines.length;
			}
			await onLedgerChanged(accountId);
		});
	return counted;
}
