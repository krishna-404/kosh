import { db } from "@backend/db/db";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { logger } from "@backend/utils/logger.utils";
import { teamUserIds } from "./recipients.team.service";

// Whether each data source and scheduled job Kosh depends on worked on its
// last try. One that fails twice running (one failure is often just the
// network) tells the superadmins at once, once per outage; while it stays
// down it is on their daily list. Recording never throws: it must not stop
// the work it watches.

/** Tries in a row that must fail before the team is told. */
const FAILURES_BEFORE_ALERT = 2;

/** What each source is called in the team's messages. */
const SOURCE_NAMES: Record<string, string> = {
	nse_prices: "NSE’s daily price files",
	bse_prices: "BSE’s daily price files",
	nse_corporate_actions: "NSE’s corporate-actions feed",
	nse_announcements: "NSE’s company announcements",
	fund_prices: "Fund prices (AMFI and mfapi)",
	share_list: "Dhan’s public list of shares",
};
export const sourceName = (source: string): string =>
	SOURCE_NAMES[source] ??
	(source.startsWith("broker:")
		? `${source.slice(7)}’s API`
		: source.startsWith("job:")
			? `The “${source.slice(4)}” job`
			: source);

/** The key a scheduled job's runs are recorded under. */
export const jobSource = (label: string): string => `job:${label}`.slice(0, 80);

/** Record one try of a source: worked when `problems` is empty. */
export async function recordSource(
	source: string,
	problems: readonly string[],
): Promise<void> {
	try {
		const now = Date.now();
		const before = await db.sourceHealth
			.where({ source })
			.select("ok", "failures", "failingSince", "alertedAt")
			.takeOptional();
		if (problems.length === 0) {
			const worked = {
				ok: true,
				failures: 0,
				lastError: null,
				lastCheckedAt: now,
				lastOkAt: now,
				failingSince: null,
				alertedAt: null,
			};
			if (before) await db.sourceHealth.where({ source }).update(worked);
			else await db.sourceHealth.create({ source, ...worked });
			return;
		}
		const failures = (before && !before.ok ? before.failures : 0) + 1;
		const failingSince = (before && !before.ok && before.failingSince) || now;
		const lastError = problems.slice(0, 3).join("; ").slice(0, 1000);
		const tell = failures >= FAILURES_BEFORE_ALERT && !before?.alertedAt;
		const failed = {
			ok: false,
			failures,
			lastError,
			lastCheckedAt: now,
			failingSince,
			alertedAt: tell ? now : (before?.alertedAt ?? null),
		};
		if (before) await db.sourceHealth.where({ source }).update(failed);
		else await db.sourceHealth.create({ source, ...failed });
		if (tell)
			await notify(await teamUserIds(), "team_alert", {
				title: `${sourceName(source)} stopped working`,
				body: `Failed ${failures} times running. Last error: ${lastError}`,
				path: "/superadmin/actions",
			});
	} catch (error) {
		logger.warn({ err: error, source }, "Could not record a source's health");
	}
}

/**
 * Run one step that reads `source`, and record whether it worked: the
 * problems it added to `problems`, or the error it threw (thrown on).
 */
export async function watchSource<T>(
	source: string,
	problems: string[],
	step: () => Promise<T>,
): Promise<T> {
	const from = problems.length;
	try {
		const result = await step();
		await recordSource(source, problems.slice(from));
		return result;
	} catch (error) {
		await recordSource(source, [
			...problems.slice(from),
			error instanceof Error ? error.message : String(error),
		]);
		throw error;
	}
}

/** Run a scheduled job and record whether it worked (thrown on). */
export const watchJob = <T>(
	label: string,
	work: () => Promise<T>,
): Promise<T> => watchSource(jobSource(label), [], work);
