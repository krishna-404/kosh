import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { env } from "@backend/configs/env.config";
import { handleSuperadminMcp } from "@backend/request_handlers/superadmin_mcp.handler";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	presentedToken,
	READER_ROLE,
	refuseQuery,
	tokenMatches,
} from "./lib/guard.superadmin_mcp";
import {
	closeReaderPool,
	readObjects,
	readOnly,
} from "./services/sql.superadmin_mcp.service";

// The superadmin MCP reads production data for Claude sessions. These check
// the walls: the secret, the read-only connection, and the role that cannot
// see a single secret column.

const SECRET = "s".repeat(48);

afterAll(async () => {
	await closeReaderPool();
});

describe("the guard", () => {
	it("lets one read through and nothing else", () => {
		expect(refuseQuery("select 1")).toBeNull();
		expect(refuseQuery("  WITH a AS (SELECT 1) SELECT * FROM a;  ")).toBeNull();
		expect(refuseQuery("explain select * from trades")).toBeNull();
		expect(refuseQuery("delete from trades")).toMatch(/only reads/);
		expect(refuseQuery("select 1; delete from trades")).toMatch(
			/One statement/,
		);
		expect(refuseQuery("select set_config('role', 'postgres', true)")).toMatch(
			/set_config/,
		);
		expect(refuseQuery("select pg_read_file('/etc/passwd')")).toMatch(
			/pg_read_file/,
		);
		expect(
			refuseQuery("select query_to_xml('select 1', true, true, '')"),
		).toMatch(/query_to_xml/);
		expect(refuseQuery("")).toMatch(/Give a query/);
	});

	it("takes the secret from either header, and compares it in constant time", () => {
		expect(presentedToken({ authorization: `Bearer ${SECRET}` })).toBe(SECRET);
		expect(presentedToken({ "x-kosh-superadmin-key": SECRET })).toBe(SECRET);
		expect(presentedToken({})).toBeNull();
		expect(tokenMatches(SECRET, SECRET)).toBe(true);
		expect(tokenMatches(`${SECRET}x`, SECRET)).toBe(false);
		expect(tokenMatches(null, SECRET)).toBe(false);
	});
});

describe("the reader role", () => {
	it("cannot read any column that holds a secret", async () => {
		// Columns whose names look secret but hold none.
		const harmless = new Set([
			"accounts.access_token_expires_at",
			"accounts.refresh_token_expires_at",
			"broker_connections.api_key_ending",
			"broker_connections.token_expires_at",
			"feature_flags.key",
			"provider_payloads.key",
			"rate_limits.key",
			"rate_limits.tokens",
			"settings.key",
			"settings.value",
			"raw_ledger_lines.value_date",
			"trades.gross_value",
			"trades.net_value",
		]);
		// pg_attribute, not information_schema: the latter only lists what the role may read.
		const columns = await readObjects(
			`SELECT c.relname || '.' || a.attname AS col,
			        has_column_privilege($1, c.oid, a.attname, 'SELECT') AS readable
			 FROM pg_attribute a
			 JOIN pg_class c ON c.oid = a.attrelid
			 JOIN pg_namespace n ON n.oid = c.relnamespace
			 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
			   AND a.attnum > 0 AND NOT a.attisdropped
			   AND a.attname ~* '(password|token|secret|sealed|key|hash|private|credential|otp|value|cookie)'`,
			[READER_ROLE],
			1000,
		);
		const leaking = columns
			.filter((c) => c.readable && !harmless.has(c.col as string))
			.map((c) => c.col);
		// A new secret column: add it to `hidden` in db/migrations/recurrent/superadmin_reader.sql.
		// A new harmless one: add it to `harmless` above.
		expect(leaking).toEqual([]);
		expect(columns.find((c) => c.col === "accounts.password")?.readable).toBe(
			false,
		);
		expect(
			columns.find((c) => c.col === "broker_connections.access_token_sealed")
				?.readable,
		).toBe(false);
	});

	it("reads everything else, and nothing can be written", async () => {
		const ok = await readOnly(
			{ text: "select count(*) as n from trades" },
			{ limit: 10 },
		);
		expect(ok.columns).toEqual(["n"]);

		await expect(
			readOnly({ text: "select token from sessions" }, { limit: 10 }),
		).rejects.toThrow(/permission denied/);
		await expect(
			readOnly({ text: "select * from accounts" }, { limit: 10 }),
		).rejects.toThrow(/permission denied/);
		await expect(
			readOnly({ text: "delete from trades" }, { limit: 10 }),
		).rejects.toThrow(/only reads/);
		// EXPLAIN ANALYZE runs its statement unwrapped: the database itself refuses the write.
		await expect(
			readOnly(
				{
					text: "explain analyze with gone as (delete from settings returning key) select * from gone",
				},
				{ limit: 10 },
			),
		).rejects.toThrow(/read-only transaction|permission denied/);
	});

	it("says when rows were cut", async () => {
		const answer = await readOnly(
			{ text: "select generate_series(1, 50) as n" },
			{ limit: 10 },
		);
		expect(answer.rows).toHaveLength(10);
		expect(answer.cut).toBe(true);
	});
});

describe("/superadmin", () => {
	let server: Server;
	let url: string;
	const was = env.SUPERADMIN_MCP_TOKEN;

	beforeAll(async () => {
		server = createServer((req, res) => void handleSuperadminMcp(req, res));
		await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
		url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/superadmin`;
	});
	afterAll(async () => {
		env.SUPERADMIN_MCP_TOKEN = was;
		await new Promise((done) => server.close(done));
	});

	const post = (headers: Record<string, string>) =>
		fetch(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				...headers,
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
		});

	it("does not exist without a secret set, and turns away anyone without it", async () => {
		env.SUPERADMIN_MCP_TOKEN = undefined;
		expect((await post({ authorization: `Bearer ${SECRET}` })).status).toBe(
			404,
		);

		env.SUPERADMIN_MCP_TOKEN = SECRET;
		expect((await post({})).status).toBe(401);
		expect(
			(await post({ authorization: "Bearer not-the-secret" })).status,
		).toBe(401);
		// Browsers never: not even with the secret.
		expect(
			(
				await post({
					authorization: `Bearer ${SECRET}`,
					origin: "https://kosh.example.com",
				})
			).status,
		).toBe(403);
	});

	it("answers an MCP client holding the secret, with read-only tools", async () => {
		env.SUPERADMIN_MCP_TOKEN = SECRET;
		const client = new Client({ name: "test", version: "1.0.0" });
		await client.connect(
			new StreamableHTTPClientTransport(new URL(url), {
				requestInit: { headers: { "X-Kosh-Superadmin-Key": SECRET } },
			}),
		);
		const { tools } = await client.listTools();
		expect(tools.map((t) => t.name).sort()).toEqual([
			"account",
			"find",
			"instrument",
			"market",
			"review_queue",
			"schema",
			"sql",
		]);
		expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);

		const sql = await client.callTool({
			name: "sql",
			arguments: { query: "select 2 + 2 as four" },
		});
		expect(JSON.stringify(sql.content)).toContain("4");

		const refused = await client.callTool({
			name: "sql",
			arguments: { query: "update users set name = 'x'" },
		});
		expect(refused.isError).toBe(true);

		const schema = await client.callTool({
			name: "schema",
			arguments: { table: "accounts" },
		});
		const text = JSON.stringify(schema.content);
		expect(text).toContain("provider_id");
		expect(text).not.toContain("password");

		const missing = await client.callTool({
			name: "account",
			arguments: { accountId: "nope" },
		});
		expect(JSON.stringify(missing.content)).toContain('\\"found\\": false');
		await client.close();
	});
});
