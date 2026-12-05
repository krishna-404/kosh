import { isTest } from "@backend/configs/env.config";
import { underLock } from "@backend/cron_jobs/under_lock.cron";
import { todayInIndia } from "@backend/modules/metrics/services/dates.metrics";
import { sendTeamDigest } from "@backend/modules/team/services/digest.team.service";
import cron, { type ScheduledTask } from "node-cron";

const DIGEST_LOCK_KEY = 823_401_101_004n;

let scheduledTask: ScheduledTask | null = null;

/**
 * Daily: Kosh's team (the superadmins) gets one list of everything waiting on
 * it. 03:13 UTC (08:43 IST): after the night's price sync, before the day.
 */
export function startTeamDigestCron(): void {
	if (isTest || scheduledTask) return;
	scheduledTask = cron.schedule("13 3 * * *", () => {
		void underLock(DIGEST_LOCK_KEY, "Kosh’s team’s daily list", () =>
			sendTeamDigest(todayInIndia()),
		);
	});
}

export function stopTeamDigestCron(): void {
	scheduledTask?.stop();
	scheduledTask = null;
}
