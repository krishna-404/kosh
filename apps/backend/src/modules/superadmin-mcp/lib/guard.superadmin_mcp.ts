import { createHash, timingSafeEqual } from "node:crypto";

/**
 * What the superadmin MCP lets through. Pure: no database, no network.
 *
 * The real walls are elsewhere — the SQL runs in a READ ONLY transaction, as
 * `kosh_superadmin_reader` (a role that can read every table and no secret column;
 * `db/migrations/recurrent/superadmin_reader.sql`), one statement at a time.
 * These checks refuse early what those walls would refuse anyway, and the
 * few functions that could step around them (`set_config('role', …)` would
 * put the session user back).
 */

export const READER_ROLE = "kosh_superadmin_reader";

const READS = /^(select|with|table|values|explain)\b/i;
const STEPS_AROUND =
	/\b(set_config|pg_read_\w*|pg_ls_\w*|pg_stat_file|lo_\w+|dblink\w*|pg_terminate_backend|pg_cancel_backend|pg_sleep\w*|pg_advisory\w*|copy|\w*_to_xml\w*|pg_reload_conf|pg_rotate_logfile)\b/i;

/** The statement without the semicolon and space it may end with. */
export const oneStatement = (sql: string): string =>
	sql.trim().replace(/;\s*$/, "").trim();

/** Why this query is refused, or null when it may run. */
export function refuseQuery(sql: string): string | null {
	const text = oneStatement(sql);
	if (!text) return "Give a query.";
	if (!READS.test(text))
		return "Only SELECT, WITH, TABLE, VALUES and EXPLAIN — this connection only reads.";
	if (text.includes(";")) return "One statement at a time.";
	const step = STEPS_AROUND.exec(text);
	if (step) return `${step[1]} is not allowed here.`;
	return null;
}

/** A query to read at most `limit + 1` rows of, so a cut can be noticed. EXPLAIN is left alone. */
export function limited(sql: string, limit: number): string {
	const text = oneStatement(sql);
	return /^explain\b/i.test(text)
		? text
		: `SELECT * FROM (\n${text}\n) AS superadmin_q LIMIT ${limit + 1}`;
}

/** The token from `Authorization: Bearer …` or `X-Kosh-Superadmin-Key`. */
export function presentedToken(
	headers: Record<string, string | string[] | undefined>,
): string | null {
	const one = (v: string | string[] | undefined) =>
		Array.isArray(v) ? v[0] : v;
	const bearer = /^Bearer\s+(.+)$/i.exec(one(headers.authorization) ?? "");
	return (
		bearer?.[1]?.trim() || one(headers["x-kosh-superadmin-key"])?.trim() || null
	);
}

/** Constant-time comparison, whatever the lengths. */
export function tokenMatches(given: string | null, expected: string): boolean {
	if (!given) return false;
	const digest = (v: string) => createHash("sha256").update(v).digest();
	return timingSafeEqual(digest(given), digest(expected));
}
