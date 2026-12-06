import { db } from "@backend/db/db";
import {
	jobSource,
	recordSource,
} from "@backend/modules/team/services/health.team.service";
import { captureBackendException } from "@backend/utils/backend-error-tracking.utils";
import { logger } from "@backend/utils/logger.utils";
import * as Sentry from "@sentry/node";

/**
 * One run of a scheduled job, on one server at a time (ported from
 * MyPropInfo): a transaction-scoped advisory lock, so a second instance skips
 * the tick instead of doubling it. A failure is logged and sent to Sentry; a
 * job that only logged its failures went unseen; one failing twice running
 * tells Kosh's team (`source_health`). Each run is a trace of its own.
 */
export const underLock = async (
	key: bigint,
	label: string,
	work: () => Promise<unknown>,
): Promise<void> => {
	let ran = false;
	try {
		await Sentry.startSpan(
			{ name: label, op: "cron", forceTransaction: true },
			() =>
				db.$transaction(async () => {
					// raw-sql: a transaction-scoped advisory lock (ADR-B02); the ORM has no method for one.
					const lock = await db.$query<{ acquired: boolean }>`
					SELECT pg_try_advisory_xact_lock(${key}::bigint) AS acquired
				`;
					if (!lock.rows[0]?.acquired) return;
					ran = true;
					const result = await work();
					logger.info({ result }, label);
				}),
		);
		if (ran) await recordSource(jobSource(label), []);
	} catch (error) {
		logger.error({ err: error }, `${label} failed`);
		captureBackendException(error, {
			captureAll: true,
			tags: { handler: label },
		});
		// After the rollback, so it stays: a job failing twice running tells Kosh's team.
		if (ran)
			await recordSource(jobSource(label), [
				error instanceof Error ? error.message : String(error),
			]);
	}
};
