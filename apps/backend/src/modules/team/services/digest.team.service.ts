import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import { notify } from "@backend/modules/notifications/services/notify.notifications.service";
import { sourceName } from "./health.team.service";
import { teamUserIds } from "./recipients.team.service";

// Once a day, everything that waits on Kosh's team, in one message: actions
// to decide, sources and jobs that are failing, prices that stopped arriving,
// held shares Kosh has no price for, and the superadmin MCP's SQL tool being
// off. Nothing waiting, nothing sent. No amounts and no one's name: shares,
// kinds and counts only.

/** Prices older than this many days, with the market open in between, have stopped arriving. */
const STALE_AFTER_DAYS = 4;
/** Items named per section; the rest are counted. */
const NAMED = 6;

const listed = (names: string[]): string =>
	names.length <= NAMED
		? names.join(", ")
		: `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more`;

const day = (epochOrDate: number | string): string =>
	new Date(epochOrDate).toLocaleDateString("en-IN", {
		day: "numeric",
		month: "short",
		timeZone: "Asia/Kolkata",
	});

interface TeamDigest {
	title: string;
	/** One line per thing waiting. */
	body: string;
	/** How many things wait. */
	count: number;
}

/** What waits on the team today; null when nothing does. */
export async function buildTeamDigest(
	today: string,
): Promise<TeamDigest | null> {
	const lines: string[] = [];
	let count = 0;

	// 1. Corporate actions only a superadmin can decide (those already in effect).
	const waiting = await db.$query<{
		symbol: string;
		kind: string;
		why: string | null;
	}>`
		SELECT i.symbol_canonical AS symbol, a.action_type AS kind, a.state_reason AS why
		FROM corporate_actions a JOIN instruments i ON i.id = a.instrument_id
		WHERE a.state = 'review' AND a.ex_date <= ${today}::date
		ORDER BY a.ex_date DESC`;
	if (waiting.rows.length > 0) {
		count += waiting.rows.length;
		const words = waiting.rows.map(
			(r) => `${r.symbol} ${r.kind.replace(/_/g, " ")}`,
		);
		lines.push(
			`${waiting.rows.length} corporate ${waiting.rows.length === 1 ? "action" : "actions"} to decide: ${listed(words)}.`,
		);
	}

	// 2. Data sources and scheduled jobs failing now.
	const failing = await db.sourceHealth
		.where({ ok: false })
		.select("source", "failures", "failingSince", "lastError");
	for (const s of failing) {
		count++;
		lines.push(
			`${sourceName(s.source)} failing since ${day(s.failingSince ?? Date.now())} (${s.failures} ${s.failures === 1 ? "try" : "tries"}): ${s.lastError ?? "no detail"}.`,
		);
	}

	// 3. Prices that stopped arriving without any source saying it failed.
	const newest = await db.$query<{ last: string | null }>`
		SELECT max(bar_date)::text AS last FROM price_bars WHERE source = 'nse'`;
	const last = newest.rows[0]?.last;
	if (last && last < addDays(today, -STALE_AFTER_DAYS)) {
		count++;
		lines.push(`No new NSE prices since ${day(last)}.`);
	}

	// 4. Shares someone holds that Kosh has no price for at all (valued at their last trade).
	const unpriced = await db.$query<{ symbol: string }>`
		SELECT i.symbol_canonical AS symbol FROM instruments i
		WHERE i.slug IS NULL
			AND NOT EXISTS (SELECT 1 FROM price_bars b WHERE b.instrument_id = i.id)
			AND (SELECT coalesce(sum(CASE WHEN t.side = 'buy' THEN t.quantity ELSE -t.quantity END), 0)
				FROM trades t WHERE t.instrument_id = i.id AND t.is_live) > 0
		ORDER BY 1`;
	if (unpriced.rows.length > 0) {
		count += unpriced.rows.length;
		lines.push(
			`${unpriced.rows.length} held ${unpriced.rows.length === 1 ? "share has" : "shares have"} no price source: ${listed(unpriced.rows.map((r) => r.symbol))}.`,
		);
	}

	// 5. The superadmin MCP's SQL tool is off: the database user could not create its read-only role.
	if (env.SUPERADMIN_MCP_TOKEN) {
		const role = await db.$query<{ found: boolean }>`
			SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kosh_superadmin_reader') AS found`;
		if (!role.rows[0]?.found) {
			count++;
			lines.push(
				"The superadmin MCP’s SQL tool is off: the database user cannot create the kosh_superadmin_reader role. Create it once as a database owner, then run the migrations again.",
			);
		}
	}

	if (count === 0) return null;
	return {
		title: `${count} ${count === 1 ? "thing waits" : "things wait"} for Kosh’s team`,
		body: lines.join("\n"),
		count,
	};
}

/**
 * Send today's list to every superadmin, if anything waits; once a day,
 * however many servers run the job. Returns how many things it listed.
 */
export async function sendTeamDigest(today: string): Promise<number> {
	const digest = await buildTeamDigest(today);
	if (!digest) return 0;
	const claimed = await db.$query`
		INSERT INTO team_digests (day, items) VALUES (${today}::date, ${digest.count})
		ON CONFLICT (day) DO NOTHING`;
	if (claimed.rowCount === 0) return 0;
	await notify(await teamUserIds(), "team_digest", {
		title: digest.title,
		body: digest.body,
		path: "/superadmin/actions",
	});
	return digest.count;
}
