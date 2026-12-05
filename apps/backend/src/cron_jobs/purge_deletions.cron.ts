import { underLock } from "@backend/cron_jobs/under_lock.cron";
import { purgeDueDeletions } from "@backend/modules/users/services/deletion.users.service";
import cron, { type ScheduledTask } from "node-cron";

const PURGE_LOCK_KEY = 823_401_101_003n;

let scheduledTask: ScheduledTask | null = null;

/** Daily: carry out every deletion whose grace period has run out. */
export function startPurgeDeletionsCron(): void {
	if (scheduledTask) return;
	// 02:41 UTC, off the hour and away from the other nightly jobs.
	scheduledTask = cron.schedule("41 2 * * *", () => {
		void underLock(PURGE_LOCK_KEY, "Deletions past their grace", () =>
			purgeDueDeletions(),
		);
	});
}

export function stopPurgeDeletionsCron(): void {
	scheduledTask?.stop();
	scheduledTask = null;
}
