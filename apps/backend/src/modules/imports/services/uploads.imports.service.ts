import { db } from "@backend/db/db";
import { onLedgerChanged } from "@backend/modules/metrics/services/ledger_changed";
import {
	atLeast,
	requireAccess,
	requireAccountLevel,
	usersById,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import type { Upload } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { ORPCError } from "@orpc/server";
import { replaceTaxPnlSales } from "./tax_pnl_sales.imports.service";

// An account's uploads (and broker syncs): listing them, and undoing one.
// Undoing is an event — rows are marked not live, never deleted.

/**
 * Undo an upload as a unit: a retraction event; the batch marked retracted;
 * every event it produced superseded; every row it produced — and every
 * answer given about its lines — marked not live, so the same file can be
 * uploaded again later. Deletes nothing.
 *
 * An owner can undo any upload; someone who can edit, only their own.
 */
export async function undoUpload(input: {
	batchId: string;
	reason?: string;
}): Promise<{ accountId: string; fileName: string | null }> {
	const { userId } = requireAccess();
	// Scoped: a batch of an account the caller cannot see is "not found".
	const batch = await db.importBatches
		.where({ id: input.batchId })
		.select("id", "accountId", "kind", "status", "uploadedByUserId", "fileName")
		.takeOptional();
	if (!batch)
		throw new ORPCError("NOT_FOUND", {
			status: 404,
			message: "Upload not found",
		});
	const level = requireAccountLevel(batch.accountId, "edit");
	if (level !== "owner" && batch.uploadedByUserId !== userId)
		throw new ORPCError("FORBIDDEN", {
			status: 403,
			message: "You can undo uploads you made. An owner can undo this one.",
		});
	if (batch.status === "retracted")
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: "This upload was already undone.",
		});

	await db.$transaction(async () => {
		const retraction = await db.events.create({
			accountId: batch.accountId,
			kind: "retraction",
			payload: { batchId: batch.id, fileName: batch.fileName },
			actor: "user",
			userId,
			occurredAt: Date.now(),
			reason: input.reason?.trim() || "Upload undone",
		});
		// Everything this batch produced carries its id in the event payload —
		// including answers people gave about its lines.
		await db.events
			.where({
				kind: {
					in: ["trade_recognized", "cash_flow_classified", "user_resolution"],
				},
				supersededByEventId: null,
				payload: { jsonSupersetOf: { batchId: batch.id } },
			})
			.update({
				supersededByEventId: retraction.id,
			});

		// Whatever those events produced is no longer part of the ledger.
		const retracted = db.events
			.where({ supersededByEventId: retraction.id })
			.select("id");
		await db.trades
			.where({ recognizedEventId: { in: retracted } })
			.update({ isLive: false });
		await db.cashFlows
			.where({ classifiedEventId: { in: retracted } })
			.update({ isLive: false });
		await db.rawTrades.where({ batchId: batch.id }).update({ isLive: false });
		await db.rawLedgerLines
			.where({ batchId: batch.id })
			.update({ isLive: false });
		await db.rawHoldingsSnapshots
			.where({ batchId: batch.id })
			.update({ isLive: false });
		await db.rawShareCredits
			.where({ batchId: batch.id })
			.update({ isLive: false });
		await db.rawFnoResults
			.where({ batchId: batch.id })
			.update({ isLive: false });
		await db.importBatches
			.where({ id: batch.id })
			.update({ status: "retracted", retractionEventId: retraction.id });
		// A tradebook gone: the Tax P&L's sales on its days count again.
		if (batch.kind === "tradebook" || batch.kind === "tax_pnl")
			await replaceTaxPnlSales(batch.accountId);
		await onLedgerChanged(batch.accountId);
	});
	return { accountId: batch.accountId, fileName: batch.fileName };
}

/** An account's uploads, newest first, with who made each and whether the caller may undo it. */
export async function listUploads(accountId: string): Promise<Upload[]> {
	const level = requireAccountLevel(accountId, "view");
	const { userId } = requireAccess();
	const batches = await db.importBatches
		.where({ accountId, status: { in: ["applied", "retracted"] } })
		.order({ createdAt: "DESC" })
		.select(
			"id",
			"kind",
			"status",
			"fileName",
			"broker",
			"appliedAt",
			"createdAt",
			"uploadedByUserId",
			"stats",
			"spanFrom",
			"spanTo",
			"coversFrom",
			"coversTo",
		);
	const users = await usersById(batches.map((b) => b.uploadedByUserId));
	const canEdit = atLeast(level, "edit");
	return batches.map((b) => {
		const mine = b.uploadedByUserId === userId;
		const live = b.status === "applied";
		const allowed = live && (level === "owner" || (canEdit && mine));
		return {
			batchId: b.id,
			fileName: b.fileName,
			kind: b.kind,
			broker: b.broker,
			status: live ? ("applied" as const) : ("retracted" as const),
			at: b.appliedAt ?? b.createdAt,
			byName: users.get(b.uploadedByUserId)?.name ?? "Someone",
			byMe: mine,
			added: Number((b.stats as { new?: number } | null)?.new ?? 0),
			span: b.spanFrom && b.spanTo ? { from: b.spanFrom, to: b.spanTo } : null,
			covers:
				b.coversFrom && b.coversTo
					? { from: b.coversFrom, to: b.coversTo }
					: null,
			canUndo: allowed,
			undoBlocked:
				live && canEdit && !allowed
					? "You can undo uploads you made. An owner can undo this one."
					: null,
		};
	});
}
