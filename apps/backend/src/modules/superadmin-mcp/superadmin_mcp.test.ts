import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { handleSuperadminMcp } from "@backend/request_handlers/superadmin_mcp.handler";
import { defaultContext } from "@backend/test/setup";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createRouterClient } from "@orpc/server";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "vitest";
import { presentedToken, tokenMatches } from "./lib/guard.superadmin_mcp";

// The superadmin MCP reads production data for Claude sessions. These check
// the walls — the secret, the read-only transaction, answers that never
// carry a secret — and that each tool answers what it says.

const SECRET = "s".repeat(48);
const SEALED = "SEALED-NEVER-SHOWN";
const ALPHAX = "INETK1A01011";

const csv = (rows: string[]) => rows.join("\n");
const LEDGER = csv([
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI a1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,50050.000000,0.000000,49950.000000",
	"Closing Balance,,,,,,49950.000000",
]);
const TRADEBOOK = csv([
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAX,${ALPHAX},2024-01-02,NSE,EQ,EQ,buy,false,100,500,T1,O1,2024-01-02T10:00:00`,
]);

describe("the guard", () => {
	it("takes the secret from either header, and compares it in constant time", () => {
		expect(presentedToken({ authorization: `Bearer ${SECRET}` })).toBe(SECRET);
		expect(presentedToken({ "x-kosh-superadmin-key": SECRET })).toBe(SECRET);
		expect(presentedToken({})).toBeNull();
		expect(tokenMatches(SECRET, SECRET)).toBe(true);
		expect(tokenMatches(`${SECRET}x`, SECRET)).toBe(false);
		expect(tokenMatches(null, SECRET)).toBe(false);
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

	describe("for an MCP client holding the secret", () => {
		let client: Client;
		let accountId: string;
		let instrumentId: string;
		let unfix: () => void;

		/** A tool's answer, parsed; and its text, to look for anything secret. */
		const call = async (name: string, args: Record<string, unknown> = {}) => {
			const result = await client.callTool({ name, arguments: args });
			const [first] = result.content as { type: string; text: string }[];
			expect(result.isError ?? false, first?.text).toBe(false);
			const text = first?.text ?? "";
			expect(text).not.toContain(SEALED);
			expect(text).not.toMatch(/"\w*(password|sealed|secret|inviteToken)\w*"/i);
			return JSON.parse(text);
		};

		beforeEach(async () => {
			if (!defaultContext) throw new Error("defaultContext not initialized");
			unfix = useFixedToday("2025-01-01");
			clearSeriesCache();
			const portfolio = createRouterClient(portfolioRouter, {
				context: defaultContext,
			});
			const imports = createRouterClient(importsRouter, {
				context: defaultContext,
			});
			const holder = (await portfolio.createPerson({ displayName: "Asha" })).id;
			accountId = (
				await portfolio.createAccount({
					personId: holder,
					broker: "zerodha",
					label: "Asha · Zerodha",
				})
			).id;
			for (const [fileName, text] of [
				["ledger.csv", LEDGER],
				["tradebook.csv", TRADEBOOK],
			] as const)
				await imports.apply({
					accountId,
					fileName,
					contentBase64: Buffer.from(text).toString("base64"),
				});
			await db.brokerConnections.create({
				accountId,
				broker: "zerodha",
				clientId: "AB1234",
				apiKeySealed: SEALED,
				apiSecretSealed: SEALED,
				accessTokenSealed: SEALED,
			});
			instrumentId = (await db.instruments.findBy({ isin: ALPHAX })).id;
			await db.priceBars.create({
				instrumentId,
				barDate: "2024-12-31",
				close: "600",
				source: "test",
			});

			env.SUPERADMIN_MCP_TOKEN = SECRET;
			client = new Client({ name: "test", version: "1.0.0" });
			await client.connect(
				new StreamableHTTPClientTransport(new URL(url), {
					requestInit: { headers: { "X-Kosh-Superadmin-Key": SECRET } },
				}),
			);
		});
		afterEach(async () => {
			unfix();
			await client.close();
		});

		it("offers fixed, read-only tools and no free SQL", async () => {
			const { tools } = await client.listTools();
			expect(tools.map((t) => t.name).sort()).toEqual([
				"account",
				"cash_flows",
				"figures",
				"find",
				"instrument",
				"ledger",
				"market",
				"prices",
				"review_queue",
				"trades",
			]);
			expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(
				true,
			);
		});

		it("finds an account and shows all of it, without its sealed keys", async () => {
			const found = await call("find", { text: "Asha" });
			expect(found.accounts.map((a: { id: string }) => a.id)).toContain(
				accountId,
			);
			expect((await call("find", { text: "AB1234" })).accounts[0].id).toBe(
				accountId,
			);

			const all = await call("account", { accountId });
			expect(all.found).toBe(true);
			expect(all.account.holder).toBe("Asha");
			expect(all.connections[0].clientId).toBe("AB1234");
			expect(all.counts).toMatchObject({
				trades: 1,
				ledgerLines: 2,
				firstTrade: "2024-01-02",
			});
			expect(
				all.grants.some((g: { level: string }) => g.level === "owner"),
			).toBe(true);

			expect((await call("account", { accountId: "nope" })).found).toBe(false);
		});

		it("shows the ledger as Kosh read it, the trades, and the flows by kind", async () => {
			const lines = await call("ledger", { accountId });
			expect(
				lines.map((l: { classification: string }) => l.classification),
			).toEqual(["external_deposit", "trade_settlement"]);
			expect(lines[0].rule).toEqual(expect.any(String));
			expect(
				await call("ledger", { accountId, from: "2024-01-02" }),
			).toHaveLength(1);

			const [trade] = await call("trades", { accountId });
			expect(trade).toMatchObject({
				symbol: "ALPHAX",
				side: "buy",
				tradeDate: "2024-01-02",
			});

			const flows = await call("cash_flows", {
				accountId,
				classification: "external_deposit",
			});
			expect(
				flows.byKind.find(
					(k: { classification: string }) =>
						k.classification === "external_deposit",
				),
			).toMatchObject({ flows: 1 });
			expect(flows.rows).toHaveLength(1);
		});

		it("computes the figures as the owner is shown them", async () => {
			const figures = await call("figures", { accountId });
			expect(figures.asUser).toEqual(expect.any(String));
			expect(figures.charges.total).toBe("50.00");
			expect(figures.holdings.holdings).toHaveLength(1);
			expect(figures.returns.scope).toBeDefined();
		});

		it("shows a share, its prices, the review queue and the market sync", async () => {
			const share = await call("instrument", { text: ALPHAX });
			expect(share.instruments[0].id).toBe(instrumentId);
			expect(share.holders[0]).toMatchObject({ accountId, trades: 1 });
			expect(share.prices[0]).toMatchObject({ bars: 1, last: "2024-12-31" });

			expect(await call("prices", { instrumentId })).toEqual([
				expect.objectContaining({ barDate: "2024-12-31" }),
			]);
			expect(Array.isArray(await call("review_queue"))).toBe(true);
			expect(await call("market")).toHaveProperty("sources");
		});
	});
});
