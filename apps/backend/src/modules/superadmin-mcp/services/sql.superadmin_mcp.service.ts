import { dbConfig } from "@backend/db/config.db";
import pg from "pg";
import { limited, READER_ROLE, refuseQuery } from "../lib/guard.superadmin_mcp";

/**
 * Read-only SQL for the superadmin MCP. Its own small pool, so a superadmin query
 * can never take a connection the app needs; every query in a READ ONLY
 * transaction with a time limit, as `kosh_superadmin_reader`, and rolled back.
 */

const TIMEOUT_MS = 15_000;
const MAX_TEXT = 20_000;

let pool: pg.Pool | null = null;
const readerPool = (): pg.Pool => {
	pool ??= new pg.Pool({
		connectionString: dbConfig.databaseURL,
		ssl: dbConfig.ssl,
		max: 2,
	});
	return pool;
};

export async function closeReaderPool(): Promise<void> {
	await pool?.end();
	pool = null;
}

export interface QueryAnswer {
	columns: string[];
	rows: unknown[][];
	/** More rows matched than were returned. */
	cut: boolean;
	ms: number;
}

export class QueryRefused extends Error {}

/**
 * Run one read. `trusted` is for Kosh's own queries (the lookup tools): they
 * name their columns, so they may run without the reader role where it could
 * not be created. Anything a person or an agent wrote needs the role.
 */
export async function readOnly(
	query: { text: string; values?: unknown[] },
	options: { limit: number; trusted?: boolean },
): Promise<QueryAnswer> {
	if (!options.trusted) {
		const refused = refuseQuery(query.text);
		if (refused) throw new QueryRefused(refused);
	}
	const started = Date.now();
	const client = await readerPool().connect();
	try {
		await client.query("BEGIN TRANSACTION READ ONLY");
		await client.query(`SET LOCAL statement_timeout = ${TIMEOUT_MS}`);
		const role = await client.query<{ ok: boolean }>(
			"SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AND pg_has_role($1, 'MEMBER') AS ok",
			[READER_ROLE],
		);
		if (role.rows[0]?.ok) await client.query(`SET LOCAL ROLE ${READER_ROLE}`);
		else if (!options.trusted)
			throw new QueryRefused(
				`The ${READER_ROLE} role is missing (the database user could not create it), so free SQL is off. The other tools still work.`,
			);

		const result = await client.query({
			text: limited(query.text, options.limit),
			values: query.values ?? [],
			rowMode: "array",
			// One statement only: `refuseQuery` turns away any ";".
		});
		const rows = result.rows as unknown[][];
		return {
			columns: result.fields.map((f) => f.name),
			rows: rows
				.slice(0, options.limit)
				.map((row) => row.map((v) => cell(v, MAX_TEXT))),
			cut: rows.length > options.limit,
			ms: Date.now() - started,
		};
	} finally {
		await client.query("ROLLBACK").catch(() => undefined);
		client.release();
	}
}

/** Rows as objects, for the lookup tools. */
export async function readObjects(
	text: string,
	values: unknown[] = [],
	limit = 200,
): Promise<Record<string, unknown>[]> {
	const answer = await readOnly({ text, values }, { limit, trusted: true });
	return answer.rows.map((row) =>
		Object.fromEntries(answer.columns.map((c, i) => [c, row[i]])),
	);
}

/** Cells as JSON can carry them: bytes as a count, big numbers as text, long text cut. */
function cell(value: unknown, maxText: number): unknown {
	if (value === null || value === undefined) return null;
	if (Buffer.isBuffer(value)) return `<${value.length} bytes>`;
	if (typeof value === "bigint") return value.toString();
	if (value instanceof Date) return value.toISOString();
	if (typeof value === "string" && value.length > maxText)
		return `${value.slice(0, maxText)}… <${value.length - maxText} more characters>`;
	return value;
}
