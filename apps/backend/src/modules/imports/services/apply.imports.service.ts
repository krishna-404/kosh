import { db } from "@backend/db/db";
import { sealBytes } from "@backend/lib/file_box";
import { onLedgerChanged } from "@backend/modules/metrics/services/ledger_changed";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import type {
	StatementPreview,
	StatementUpload,
} from "@connected-repo/zod-schemas/kosh/statements.zod";
import { ORPCError } from "@orpc/server";
import type { Analysis } from "../lib/analysis.imports";
import { analyse } from "./recognise.imports.service";

// The import pipeline: a file is read, recognised, checked and previewed
// without changing anything; applying it writes the raw rows and what Kosh
// makes of them in one transaction, or nothing at all.

/**
 * Look at a file and say what uploading it would do. Changes nothing — but
 * it is the first step of an upload, so it needs the same level as applying.
 */
export async function previewStatement(
	input: StatementUpload,
): Promise<StatementPreview> {
	requireAccountLevel(input.accountId, "edit");
	return (await analyse(input)).preview;
}

/** Put a file in: the verbatim file, its raw rows and what Kosh makes of them — all or nothing. */
export async function applyStatement(input: StatementUpload) {
	requireAccountLevel(input.accountId, "edit");
	const { userId } = requireAccess();
	const { preview, analysis, detected, bytes, sha256 } = await analyse(input);
	if (!preview.canApply || !analysis || !detected)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: preview.problem?.message ?? "This file can’t be added.",
			data: { code: preview.problem?.code },
		});

	return applyAnalysis({
		accountId: input.accountId,
		userId,
		fileName: input.fileName,
		bytes,
		sha256,
		kind: detected.kind === "dividends" ? "manual_entry" : detected.kind,
		broker: detected.broker,
		analysis,
	});
}

/**
 * Write an analysed statement — the verbatim source, its batch, its raw rows
 * and what Kosh makes of them — in one transaction. Used by uploads and by
 * a broker sync (whose "file" is the broker's API answer, kept verbatim).
 * The caller has checked the level and that the analysis may be applied.
 */
export async function applyAnalysis(input: {
	accountId: string;
	userId: string;
	fileName: string;
	bytes: Buffer;
	sha256: string;
	kind: "tradebook" | "ledger" | "holdings" | "tax_pnl" | "manual_entry";
	broker: string;
	analysis: Analysis;
}) {
	const { accountId, userId, fileName, bytes, sha256, analysis } = input;
	return db.$transaction(async () => {
		const file = await db.importFiles.create({
			accountId,
			fileName,
			sizeBytes: bytes.length,
			sha256,
			content: sealBytes(bytes),
			sealed: true,
			uploadedByUserId: userId,
		});
		const batch = await db.importBatches.create({
			accountId,
			kind: input.kind,
			status: "applied",
			contentSha256: sha256,
			uploadedByUserId: userId,
			appliedAt: Date.now(),
			stats: analysis.summary,
			importFileId: file.id,
			fileName,
			broker: input.broker,
			spanFrom: analysis.span?.from ?? null,
			spanTo: analysis.span?.to ?? null,
			meta: analysis.meta,
		});
		await analysis.write(batch.id);
		await onLedgerChanged(accountId);
		return {
			batchId: batch.id,
			added: analysis.summary.new,
			duplicates: analysis.summary.duplicate,
			questions: analysis.summary.questions,
		};
	});
}
