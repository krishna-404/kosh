import { createHash } from "node:crypto";
import { db } from "@backend/db/db";

// Where market data lands: each pull kept as received, and the closes read
// from it.

const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");

/** Keep a pull, replacing the last one under the same source and key. */
export async function savePayload(row: {
	source: string;
	key: string;
	url: string;
	status: "ok" | "missing";
	bytes: Buffer | null;
}): Promise<void> {
	const data = {
		url: row.url,
		status: row.status,
		sha256: row.bytes ? sha256(row.bytes) : null,
		sizeBytes: row.bytes?.length ?? 0,
		content: row.bytes,
		fetchedAt: Date.now(),
	};
	const updated = await db.providerPayloads
		.where({ source: row.source, key: row.key })
		.update(data);
	if (updated === 0)
		await db.providerPayloads.create({
			source: row.source,
			key: row.key,
			...data,
		});
}

export interface Bar {
	instrumentId: string;
	barDate: string;
	close: string;
	source: string;
}

/** Store daily closes; returns how many were new. */
export async function insertBars(bars: Bar[]): Promise<number> {
	let written = 0;
	for (let i = 0; i < bars.length; i += 1000) {
		const chunk = bars.slice(i, i + 1000);
		// A bar already held is left as it is: published closes do not change.
		const added = await db.priceBars
			.createMany(chunk.map((b) => ({ ...b, resolution: "1d" })))
			.onConflictDoNothing()
			.pluck("barDate");
		written += added.length;
	}
	return written;
}
