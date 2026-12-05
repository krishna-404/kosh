import { isTest } from "@backend/configs/env.config";
import {
	renewDhanLogins,
	syncAllDhan,
} from "@backend/modules/connections/services/dhan.connections.service";
import { logger } from "@backend/utils/logger.utils";
import cron, { type ScheduledTask } from "node-cron";

let tasks: ScheduledTask[] = [];

/**
 * Keep Dhan-connected accounts up to date while their login lasts (about a day).
 *
 * - 14:15 UTC (19:45 IST), market days: read the day's trades and ledger.
 *   Dhan's contract notes and ledger postings for the day are out by then.
 * - Every hour at :25: ask Dhan for another day on logins running out soon.
 *   If Dhan refuses, the login runs out and an owner logs in again.
 *
 * Each sync claims its account (`syncingSince`), so several server instances
 * never run the same one twice.
 */
export function startBrokerSyncCron(): void {
	if (isTest || tasks.length > 0) return;
	tasks = [
		cron.schedule("15 14 * * 1-5", () => {
			void syncAllDhan()
				.then((n) => logger.info({ accounts: n }, "Evening Dhan sync done"))
				.catch((error) => logger.error({ error }, "Evening Dhan sync failed"));
		}),
		cron.schedule("25 * * * *", () => {
			void renewDhanLogins().catch((error) =>
				logger.warn({ error }, "Dhan login renewal failed"),
			);
		}),
	];
}

export function stopBrokerSyncCron(): void {
	for (const task of tasks) task.stop();
	tasks = [];
}
