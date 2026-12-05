import { db } from "@backend/db/db";
import { connectionsRouter } from "@backend/modules/connections/connections.router";
import { setDhanFetchForTests } from "@backend/modules/connections/lib/dhan.client";
import { windows } from "@backend/modules/connections/services/dhan.connections.service";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// A Dhan account kept up to date from Dhan's API. Dhan itself is faked here:
// it answers the documented endpoints (docs.dhanhq.co/api/v2) with made-up
// data, and remembers the logins it handed out.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	id: context.user.id,
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	connections: createRouterClient(connectionsRouter, { context }),
});
type Person = ReturnType<typeof as>;

async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

const CLIENT = "1000000001";
const APP = { clientId: CLIENT, apiKey: "dhan-key-ABCD", apiSecret: "dhan-secret-very-private" };

/** What the fake Dhan holds and how it behaves. */
interface FakeDhan {
	loginAs: string;
	tokenGood: boolean;
	fills: Record<string, unknown>[];
	ledger: Record<string, unknown>[];
	holdings: Record<string, unknown>[];
	calls: string[];
}

const fill = (date: string, id: string, over: Record<string, unknown> = {}) => ({
	orderId: `O${id}`,
	exchangeTradeId: id,
	transactionType: "BUY",
	exchangeSegment: "NSE_EQ",
	productType: "CNC",
	customSymbol: "Infosys",
	securityId: "1594",
	tradedQuantity: 10,
	tradedPrice: 1450.5,
	isin: "INE009A01021",
	stt: 14.5,
	brokerageCharges: 0,
	exchangeTime: `${date} 09:15:03`,
	...over,
});

const line = (date: string, narration: string, voucher: string, debit: string, credit: string, runbal: string) => ({
	narration,
	voucherdate: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
		month: "short",
		day: "2-digit",
		year: "numeric",
		timeZone: "UTC",
	}),
	exchange: "ALL",
	voucherdesc: voucher,
	vouchernumber: `${date}-${voucher}`,
	debit,
	credit,
	runbal,
});

const toIso = (s: unknown) => new Date(`${String(s)} UTC`).toISOString().slice(0, 10);

function fakeDhan(state: FakeDhan) {
	const json = (body: unknown, status = 200) =>
		new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
	setDhanFetchForTests(async (url, init) => {
		const u = new URL(url);
		const headers = new Headers(init.headers);
		state.calls.push(`${init.method} ${u.pathname}`);
		if (u.host === "auth.dhan.co") {
			if (headers.get("app_secret") !== APP.apiSecret)
				return json({ errorType: "Auth", errorCode: "DH-901", errorMessage: "Invalid app credentials" }, 401);
			if (u.pathname === "/app/generate-consent")
				return json({ consentAppId: "consent-1", consentAppStatus: "GENERATED", status: "success" });
			if (u.pathname === "/app/consumeApp-consent")
				return json({
					dhanClientId: state.loginAs,
					dhanClientName: "ANIL DEMO",
					accessToken: "dhan-access-token-xyz",
					expiryTime: "2099-01-01T09:00:00.000",
				});
		}
		if (!state.tokenGood || headers.get("access-token") !== "dhan-access-token-xyz")
			return json({ errorType: "Invalid_Authentication", errorCode: "DH-901", errorMessage: "Client ID or user generated access token is invalid or expired." }, 401);
		if (u.pathname === "/v2/holdings") return json(state.holdings);
		const trades = /^\/v2\/trades\/([\d-]+)\/([\d-]+)\/(\d+)$/.exec(u.pathname);
		if (trades) {
			const [, from = "", to = "", page] = trades;
			if (page !== "0") return json([]);
			return json(state.fills.filter((f) => {
				const d = String(f.exchangeTime).slice(0, 10);
				return d >= from && d <= to;
			}));
		}
		if (u.pathname === "/v2/ledger") {
			const from = u.searchParams.get("from-date") ?? "";
			const to = u.searchParams.get("to-date") ?? "";
			// Newest first: Kosh has to put them the right way round.
			return json(state.ledger.filter((l) => toIso(l.voucherdate) >= from && toIso(l.voucherdate) <= to).reverse());
		}
		return json({ errorMessage: "not found" }, 404);
	});
}

describe("Dhan connection", () => {
	let anil: Person;
	let holderId: string;
	let dhan: string;
	let state: FakeDhan;
	let unfix: () => void;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		await db.users.where({ id: defaultContext.user.id }).update({ emailVerified: true });
		anil = as(defaultContext);
		holderId = (await anil.portfolio.createPerson({ displayName: "Anil" })).id;
		dhan = (await anil.portfolio.createAccount({ personId: holderId, broker: "dhan", label: "Anil Dhan" })).id;
		unfix = useFixedToday("2026-12-05");
		state = {
			loginAs: CLIENT,
			tokenGood: true,
			fills: [
				fill("2026-11-13", "50012345"),
				fill("2026-11-20", "50019999", { transactionType: "SELL", tradedQuantity: 4, tradedPrice: 1500 }),
				// Futures: not tracked.
				fill("2026-11-21", "777", { exchangeSegment: "NSE_FNO", isin: "" }),
			],
			ledger: [
				line("2026-11-03", "FUNDS DEPOSITED", "PAYIN", "0.00", "25000.00", "25000.00"),
				line("2026-11-14", "NSE EQ BILL", "BILL", "14519.50", "0.00", "10480.50"),
				line("2026-11-21", "NSE EQ BILL", "BILL", "0.00", "5990.20", "16470.70"),
				line("2026-11-25", "FUNDS WITHDRAWN", "PAYOUT", "5000.00", "0.00", "11470.70"),
			],
			holdings: [
				{ exchange: "ALL", tradingSymbol: "INFY", securityId: "1594", isin: "INE009A01021", totalQty: 6, dpQty: 6, t1Qty: 0, avgCostPrice: 1450.5, lastTradedPrice: 1510 },
			],
			calls: [],
		};
		fakeDhan(state);
	});

	afterEach(() => {
		setDhanFetchForTests(null);
		unfix();
	});

	async function connect() {
		await anil.connections.dhanSave({ accountId: dhan, ...APP });
		const { loginUrl } = await anil.connections.dhanStartLogin({ accountId: dhan });
		expect(loginUrl).toBe("https://auth.dhan.co/login/consentApp-login?consentAppId=consent-1");
		return anil.connections.dhanFinishLogin({ accountId: dhan, tokenId: "token-from-redirect" });
	}

	it("is offered on Dhan accounts only, with the redirect URL to give Dhan", async () => {
		const status = await anil.connections.dhanStatus({ accountId: dhan });
		expect(status).toMatchObject({ available: true, state: "not_set_up", canManage: true, canSync: true });
		expect(status.redirectUrl).toBe(`http://localhost:5174/accounts/${dhan}/dhan`);

		const zerodha = (await anil.portfolio.createAccount({ personId: holderId, broker: "zerodha", label: "Z" })).id;
		expect((await anil.connections.dhanStatus({ accountId: zerodha })).available).toBe(false);
		await expect(anil.connections.dhanSave({ accountId: zerodha, ...APP })).rejects.toMatchObject({ status: 400 });
	});

	it("keeps the key, secret and token sealed, and never sends them back", async () => {
		await connect();
		const row = await db.brokerConnections.findBy({ accountId: dhan });
		for (const sealed of [row.apiKeySealed, row.apiSecretSealed, row.accessTokenSealed]) {
			expect(sealed).toMatch(/^v1:/);
			expect(sealed).not.toContain("dhan-");
		}
		const status = await anil.connections.dhanStatus({ accountId: dhan });
		expect(status).toMatchObject({ state: "connected", clientId: CLIENT, apiKeyEnding: "ABCD", loggedInAs: "ANIL DEMO" });
		expect(JSON.stringify(status)).not.toMatch(/secret|dhan-access-token|dhan-key/);
	});

	it("lets only owners set up and log in; editors can sync; viewers only look", async () => {
		const ramesh = await signUp();
		const priya = await signUp();
		const stranger = await signUp();
		await anil.access.grant({ target: { accountId: dhan }, email: ramesh.email, level: "edit" });
		await anil.access.grant({ target: { accountId: dhan }, email: priya.email, level: "view" });

		await expect(ramesh.connections.dhanSave({ accountId: dhan, ...APP })).rejects.toMatchObject({ status: 403 });
		await expect(stranger.connections.dhanStatus({ accountId: dhan })).rejects.toMatchObject({ status: 404 });
		await expect(stranger.connections.dhanSave({ accountId: dhan, ...APP })).rejects.toMatchObject({ status: 404 });

		await connect();
		await expect(ramesh.connections.dhanStartLogin({ accountId: dhan })).rejects.toMatchObject({ status: 403 });
		await expect(ramesh.connections.dhanDisconnect({ accountId: dhan })).rejects.toMatchObject({ status: 403 });
		expect(await priya.connections.dhanStatus({ accountId: dhan })).toMatchObject({ canManage: false, canSync: false });
		await expect(priya.connections.dhanSync({ accountId: dhan })).rejects.toMatchObject({ status: 403 });

		const result = await ramesh.connections.dhanSync({ accountId: dhan });
		expect(result.ok).toBe(true);
	});

	it("finishes a login only for the person who started it, and only as the right Dhan client", async () => {
		const sunita = await signUp();
		await anil.access.grant({ target: { accountId: dhan }, email: sunita.email, level: "owner" });
		await anil.connections.dhanSave({ accountId: dhan, ...APP });
		await anil.connections.dhanStartLogin({ accountId: dhan });

		await expect(
			sunita.connections.dhanFinishLogin({ accountId: dhan, tokenId: "token-from-redirect" }),
		).rejects.toMatchObject({ data: { code: "login_expired" } });

		state.loginAs = "2000000002";
		await expect(
			anil.connections.dhanFinishLogin({ accountId: dhan, tokenId: "token-from-redirect" }),
		).rejects.toMatchObject({ data: { code: "wrong_client" } });
		expect((await anil.connections.dhanStatus({ accountId: dhan })).state).toBe("needs_login");

		// A wrong secret: Dhan refuses to start a login.
		await anil.connections.dhanSave({ accountId: dhan, ...APP, apiSecret: "wrong-secret" });
		await expect(anil.connections.dhanStartLogin({ accountId: dhan })).rejects.toMatchObject({
			data: { code: "dhan_login" },
		});
	});

	it("brings in trades, the ledger and holdings like statements, and adds nothing the second time", async () => {
		await connect();
		const result = await anil.connections.dhanSync({ accountId: dhan });
		expect(result).toMatchObject({
			ok: true,
			from: "2020-01-01",
			to: "2026-12-05",
			trades: { added: 2, duplicates: 0, questions: 0, problem: null },
			// The two bills are not something Kosh classifies without a real Dhan ledger to learn from.
			ledger: { added: 4, duplicates: 0, questions: 2, problem: null },
			holdings: { added: 1, problem: null },
			skipped: { NSE_FNO: 1 },
		});

		const trades = await db.trades.where({ accountId: dhan, isLive: true }).order("tradeDate").select("side", "quantity", "price");
		expect(trades.map((t) => [t.side, Number(t.quantity), Number(t.price)])).toEqual([
			["buy", 10, 1450.5],
			["sell", 4, 1500],
		]);
		const flows = await db.cashFlows.where({ accountId: dhan, isLive: true }).order("flowDate").select("classification", "amount");
		expect(flows.map((f) => [f.classification, Number(f.amount)])).toEqual([
			["external_deposit", 25000],
			["external_withdrawal", -5000],
		]);
		const raw = await db.rawTrades.where({ accountId: dhan }).select("brokerTradeId", "brokerSymbol", "charges");
		expect(raw.map((r) => r.brokerTradeId).sort()).toEqual(["NSE_EQ:50012345", "NSE_EQ:50019999"]);
		expect(raw[0]?.brokerSymbol).toBe("INFY");
		expect(raw.find((r) => r.brokerTradeId === "NSE_EQ:50012345")?.charges).toEqual({ total: "14.5" });

		// Each part shows in Statements, from Dhan, with the API's answer kept verbatim.
		const uploads = await anil.imports.list({ accountId: dhan });
		expect(uploads.map((u) => u.kind).sort()).toEqual(["holdings", "ledger", "tradebook"]);
		const batch = await db.importBatches.where({ accountId: dhan, kind: "tradebook" }).take();
		expect(batch.broker).toBe("dhan");
		const stored = await db.importFiles.find(batch.importFileId as string).select("content");
		expect(JSON.parse(Buffer.from(stored.content).toString()).trades).toHaveLength(3);

		const status = await anil.connections.dhanStatus({ accountId: dhan });
		expect(status).toMatchObject({ syncedThrough: "2026-12-05", syncing: false, lastSync: { ok: true } });

		// Next sync reads from a week before the last, and finds nothing new.
		state.calls = [];
		const again = await anil.connections.dhanSync({ accountId: dhan });
		expect(again).toMatchObject({
			ok: true,
			from: "2026-11-28",
			message: "Nothing new from Dhan.",
			trades: { added: 0 },
			ledger: { added: 0 },
			holdings: { added: 0 },
		});
		expect(state.calls.filter((c) => c.includes("/v2/ledger"))).toHaveLength(1);
		expect(await db.importBatches.where({ accountId: dhan }).count()).toBe(3);
	});

	it("can be undone like an upload", async () => {
		await connect();
		await anil.connections.dhanSync({ accountId: dhan });
		const batch = await db.importBatches.where({ accountId: dhan, kind: "tradebook" }).take();
		await anil.imports.undo({ batchId: batch.id });
		expect(await db.trades.where({ accountId: dhan, isLive: true }).count()).toBe(0);
	});

	it("leaves out a ledger that doesn't add up, keeps the rest, and tries it again next time", async () => {
		await connect();
		state.ledger.splice(1, 1); // a missing line breaks the running balance
		const result = await anil.connections.dhanSync({ accountId: dhan });
		expect(result.ok).toBe(false);
		expect(result.ledger?.problem).toMatch(/didn’t add up/);
		expect(result.trades?.added).toBe(2);
		expect(await db.rawLedgerLines.where({ accountId: dhan }).count()).toBe(0);
		expect((await anil.connections.dhanStatus({ accountId: dhan })).syncedThrough).toBeNull();
	});

	it("asks for a new login when Dhan refuses the token", async () => {
		await connect();
		state.tokenGood = false;
		const result = await anil.connections.dhanSync({ accountId: dhan });
		expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/log in to Dhan again/) });
		expect((await anil.connections.dhanStatus({ accountId: dhan })).state).toBe("needs_login");
		await expect(anil.connections.dhanSync({ accountId: dhan })).rejects.toMatchObject({
			data: { code: "dhan_login" },
		});
	});

	it("forgets the key and login on disconnect, keeping what was brought in", async () => {
		await connect();
		await anil.connections.dhanSync({ accountId: dhan });
		await anil.connections.dhanDisconnect({ accountId: dhan });
		const row = await db.brokerConnections.findBy({ accountId: dhan });
		expect([row.apiKeySealed, row.apiSecretSealed, row.accessTokenSealed]).toEqual([null, null, null]);
		expect((await anil.connections.dhanStatus({ accountId: dhan })).state).toBe("not_set_up");
		expect(await db.trades.where({ accountId: dhan, isLive: true }).count()).toBe(2);
	});
});

describe("Dhan sync windows", () => {
	it("cover the span in 90-day pieces, oldest first", () => {
		expect(windows("2026-01-01", "2026-04-15")).toEqual([
			{ from: "2026-01-01", to: "2026-03-31" },
			{ from: "2026-04-01", to: "2026-04-15" },
		]);
		expect(windows("2026-12-05", "2026-12-05")).toEqual([{ from: "2026-12-05", to: "2026-12-05" }]);
	});
});
