import { db } from "@backend/db/db";
import type { SyncProgress } from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { ReadProgress } from "../brokers/broker.connector";

/** Small changes (another page of fills) are written at most this often; a new step or window at once. */
const WRITE_EVERY_MS = 500;

/**
 * Keeps a running sync's progress on its connection row, so every screen
 * (the page the broker returns to, the account's card, another device) can
 * follow it by reading the status. Cleared by the sync when it ends.
 */
export function progressRecorder(
	connectionId: string,
	span: { from: string; to: string },
) {
	const now = Date.now();
	const progress: SyncProgress = {
		step: "holdings",
		window: null,
		found: { holdings: null, trades: null, ledger: null },
		...span,
		startedAt: now,
		at: now,
	};
	let written = 0;
	const write = async (force: boolean) => {
		const at = Date.now();
		if (!force && at - written < WRITE_EVERY_MS) return;
		written = at;
		progress.at = at;
		await db.brokerConnections
			.find(connectionId)
			.update({ syncProgress: structuredClone(progress) });
	};

	return {
		/** What the connector is reading now. */
		report: async (read: ReadProgress) => {
			const moved =
				read.step !== progress.step ||
				read.window?.index !== progress.window?.index;
			progress.step = read.step;
			progress.window = read.window;
			progress.found[read.step] = read.found;
			await write(moved);
		},
		/** Reading is done; what was read is being checked and put in. */
		saving: () => {
			progress.step = "saving";
			progress.window = null;
			return write(true);
		},
	};
}
