import { db } from "@backend/db/db";
import { ledgerCharges } from "@backend/modules/metrics/services/charge_parts.metrics";
import type { Book } from "./holdings.corporate_actions.service";

// Sales the ledger shows that no tradebook has. A broker charges a DP fee on
// the day shares leave the demat for a sale ("DP Charges for Sale of CDSL on
// 21/01/2026"), so a DP charge with no sale of that share in the days before
// it is a sale whose tradebook was never uploaded — the likely reason a
// holdings statement shows fewer than Kosh counts.

/** Settlement runs a day or two after the trade, and weekends and holidays fall between. */
const SETTLEMENT_DAYS = 7;

const DAY_MS = 86_400_000;
const daysBefore = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) - days * DAY_MS)
		.toISOString()
		.slice(0, 10);

/** For each share the account traded, the newest day the ledger shows it sold with no sale in the tradebooks. */
export async function salesWithoutTrades(
	accountId: string,
	book: Book | undefined,
): Promise<Map<string, string>> {
	const found = new Map<string, string>();
	const traded = [...new Set(book?.trades.map((t) => t.instrumentId) ?? [])];
	if (!book || traded.length === 0) return found;
	const flows = await db.cashFlows
		.where({ accountId, isLive: true, classification: "charge" })
		.select(
			"id",
			"flowDate",
			"amount",
			"sourceLedgerLineId",
			"classifiedEventId",
		);
	for (const charge of await ledgerCharges(flows, traded)) {
		if (charge.kind !== "dp_charge") continue;
		const from = daysBefore(charge.date, SETTLEMENT_DAYS);
		for (const [instrumentId] of charge.shares) {
			const sold = book.trades.some(
				(t) =>
					t.instrumentId === instrumentId &&
					t.quantity < 0 &&
					t.date >= from &&
					t.date <= charge.date,
			);
			if (!sold && (found.get(instrumentId) ?? "") < charge.date)
				found.set(instrumentId, charge.date);
		}
	}
	return found;
}
