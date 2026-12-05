import { db } from "@backend/db/db";
import { captureBackendException } from "@backend/utils/backend-error-tracking.utils";
import { logger } from "@backend/utils/logger.utils";
import * as Sentry from "@sentry/node";

/**
 * One run of a scheduled job, on one server at a time (ported from
 * MyPropInfo): a transaction-scoped advisory lock, so a second instance skips
 * the tick instead of doubling it. A failure is logged and sent to Sentry; a
 * job that only logged its failures went unseen. Each run is a trace of its
 * own.
 */
export const underLock = async (
	key: bigint,
	label: string,
	work: () => Promise<unknown>,
): Promise<void> => {
	try {
		await Sentry.startSpan(
			{ name: label, op: "cron", forceTransaction: true },
			() =>
				db.$transaction(async () => {
					const lock = await db.$query<{ acquired: boolean }>`
					SELECT pg_try_advisory_xact_lock(${key}::bigint) AS acquired
				`;
					if (!lock.rows[0]?.acquired) return;
					const result = await work();
					logger.info({ result }, label);
				}),
		);
	} catch (error) {
		logger.error({ err: error }, `${label} failed`);
		captureBackendException(error, {
			captureAll: true,
			tags: { handler: label },
		});
	}
};
