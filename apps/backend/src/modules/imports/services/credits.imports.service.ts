import { db } from "@backend/db/db";
import type { ShareCreditRow } from "@connected-repo/broker-parsers/rows";
import { chunks } from "../lib/analysis.imports";

// Shares a broker credited without a trade (Dhan's price-0 fills): a bonus,
// a split, a merger's new shares. Kept verbatim as evidence for the
// corporate-actions check — never as a purchase, which would count the
// shares twice once the action applies.

/** The credits not already kept for this account (and each once, however often a file repeats it). */
export async function freshCredits(
	accountId: string,
	credits: readonly ShareCreditRow[],
): Promise<ShareCreditRow[]> {
	if (credits.length === 0) return [];
	const have = new Set(
		await db.rawShareCredits
			.where({
				accountId,
				isLive: true,
				brokerRef: { in: credits.map((c) => c.brokerRef) },
			})
			.pluck("brokerRef"),
	);
	return credits.filter((c) => {
		if (have.has(c.brokerRef)) return false;
		have.add(c.brokerRef);
		return true;
	});
}

export async function writeCredits(
	batchId: string,
	accountId: string,
	credits: readonly ShareCreditRow[],
): Promise<void> {
	for (const group of chunks([...credits]))
		await db.rawShareCredits.createMany(
			group.map((c) => ({
				batchId,
				accountId,
				creditDate: c.date,
				isin: c.isin,
				brokerSymbol: c.symbol,
				brokerSecurityId: c.brokerSecurityId,
				exchange: c.exchange,
				quantity: c.quantity,
				brokerRef: c.brokerRef,
				rawRow: { ...c },
			})),
		);
}
