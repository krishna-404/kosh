import { createHash } from "node:crypto";
import { db } from "@backend/db/db";
import {
	heldGoingInto,
	loadBooks,
} from "@backend/modules/corporate-actions/services/holdings.corporate_actions.service";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import { onLedgerChanged } from "@backend/modules/metrics/services/ledger_changed";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import type { RecordTenderInput } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { ORPCError } from "@orpc/server";
import { mulToMoney } from "../lib/decimal.imports";

// Shares that left an account for money paid straight to the holder's bank:
// accepted in a buyback, or tendered in an open or delisting offer. No
// tradebook or ledger shows it (the registrar pays the bank), so the person
// records it. It is a sale like any other — the Sold tab, gains and the
// return see it — and its money counts as taken out that day (`paidToBank`).
// Kept as a batch of its own, so it is undone like an upload.

const WORDS: Record<RecordTenderInput["kind"], string> = {
	buyback: "Buyback",
	offer: "Open or delisting offer",
};

const bad = (message: string) =>
	new ORPCError("BAD_REQUEST", { status: 400, message });

export async function recordTender(
	input: RecordTenderInput,
): Promise<{ batchId: string; tradeId: string }> {
	const { userId } = requireAccess();
	requireAccountLevel(input.accountId, "edit");
	const instrument = await db.instruments
		.where({ id: input.instrumentId })
		.select("id", "isin", "symbolCanonical")
		.takeOptional();
	if (!instrument)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "Share not found",
		});
	const books = await loadBooks([input.accountId]);
	const held =
		heldGoingInto(books.get(input.accountId), addDays(input.date, 1)).get(
			instrument.id,
		) ?? 0;
	if (input.quantity > held + 1e-9)
		throw bad(
			`Kosh counts ${held} ${instrument.symbolCanonical} held on that day, fewer than ${input.quantity}.`,
		);

	const quantity = String(input.quantity);
	const price = input.price.toFixed(4);
	const entry = {
		entered: input.kind,
		instrumentId: instrument.id,
		date: input.date,
		quantity,
		price,
	};
	const fileName = `${WORDS[input.kind]}: ${instrument.symbolCanonical}`;
	return db.$transaction(async () => {
		const batch = await db.importBatches.create({
			accountId: input.accountId,
			kind: "manual_entry",
			status: "applied",
			contentSha256: createHash("sha256")
				.update(JSON.stringify({ ...entry, at: Date.now() }))
				.digest("hex"),
			uploadedByUserId: userId,
			appliedAt: Date.now(),
			stats: { total: 1, new: 1, duplicate: 0, error: 0, questions: 0 },
			fileName,
			broker: null,
			spanFrom: input.date,
			spanTo: input.date,
			meta: { tender: input.kind },
		});
		const raw = await db.rawTrades.create({
			batchId: batch.id,
			accountId: input.accountId,
			tradeDate: input.date,
			execTime: null,
			brokerSymbol: instrument.symbolCanonical,
			exchange: null,
			isin: instrument.isin,
			side: "sell",
			quantity,
			price,
			brokerTradeId: null,
			brokerOrderId: null,
			charges: null,
			rawRow: entry,
		});
		const event = await db.events.create({
			accountId: input.accountId,
			kind: "trade_recognized",
			payload: { question: "tender", batchId: batch.id, rawTradeId: raw.id },
			actor: "user",
			userId,
			occurredAt: Date.parse(`${input.date}T00:00:00Z`),
		});
		const value = mulToMoney(quantity, price);
		const trade = await db.trades.create({
			rawTradeId: raw.id,
			accountId: input.accountId,
			instrumentId: instrument.id,
			tradeDate: input.date,
			side: "sell",
			quantity,
			price,
			grossValue: value,
			totalCharges: "0.00",
			netValue: value,
			paidToBank: true,
			recognizedEventId: event.id,
		});
		await onLedgerChanged(input.accountId);
		return { batchId: batch.id, tradeId: trade.id };
	});
}
