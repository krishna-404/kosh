import { isTest } from "@backend/configs/env.config";
import { tellEndedLogins } from "@backend/modules/connections/services/ended.connections.service";
import {
	renewLogins,
	syncAllConnections,
} from "@backend/modules/connections/services/scheduled.connections.service";
import { watchJob } from "@backend/modules/team/services/health.team.service";
import { logger } from "@backend/utils/logger.utils";
import cron, { type ScheduledTask } from "node-cron";

let tasks: ScheduledTask[] = [];

/**
 * Keep broker-connected accounts (every connectable broker) up to date while
 * their login lasts (Dhan: about a day).
 *
 * - 14:15 UTC (19:45 IST), market days: read the day's trades and ledger.
 *   Brokers' contract notes and ledger postings for the day are out by then.
 * - Every hour at :25: ask each broker for more time on logins running out
 *   soon, where it allows that. If it refuses, the login runs out and the
 *   account's owners are asked to log in again (`tellEndedLogins`).
 *
 * Each sync claims its account (`syncingSince`), so several server instances
 * never run the same one twice.
 */
export function startBrokerSyncCron(): void {
	if (isTest || tasks.length > 0) return;
	tasks = [
		cron.schedule("15 14 * * 1-5", () => {
			void watchJob("Evening broker sync", syncAllConnections)
				.then((n) => logger.info({ accounts: n }, "Evening broker sync done"))
				.catch((error) =>
					logger.error({ error }, "Evening broker sync failed"),
				);
		}),
		cron.schedule("25 * * * *", () => {
			void watchJob("Broker login renewal", renewLogins)
				.catch((error) => logger.warn({ error }, "Broker login renewal failed"))
				// Whatever renewal managed, tell the owners of logins that ran out.
				.then(() => watchJob("Ended broker logins", tellEndedLogins))
				.catch((error) =>
					logger.warn({ error }, "Telling ended broker logins failed"),
				);
		}),
	];
}

export function stopBrokerSyncCron(): void {
	for (const task of tasks) task.stop();
	tasks = [];
}
