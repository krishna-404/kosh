import { db } from "@backend/db/db";
import { sealBytes } from "@backend/lib/file_box";
import { logger } from "@backend/utils/logger.utils";

/**
 * Seal the statements kept before files were sealed on upload, a few at a
 * time. Safe on several servers at once: a row is written only while it is
 * still unsealed, so it is never sealed twice. Returns how many it sealed.
 */
export async function sealOldStatements(batch = 20): Promise<number> {
	let sealed = 0;
	for (;;) {
		const rows = await db.importFiles
			.unscope("default")
			.where({ sealed: false })
			.limit(batch)
			.select("id", "content");
		if (rows.length === 0) break;
		let wrote = 0;
		for (const row of rows)
			wrote += await db.importFiles
				.unscope("default")
				.where({ id: row.id, sealed: false })
				.update({ content: sealBytes(row.content), sealed: true });
		sealed += wrote;
		// Another server took this batch: it will finish the rest.
		if (wrote === 0) break;
	}
	if (sealed > 0) logger.info({ sealed }, "Sealed statements kept unsealed");
	return sealed;
}
