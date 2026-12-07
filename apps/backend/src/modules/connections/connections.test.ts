import { db } from "@backend/db/db";
import { tbus } from "@backend/events/tbus";
import { openBytes } from "@backend/lib/file_box";
import { setDhanFetchForTests } from "@backend/modules/connections/brokers/dhan/dhan.client";
import { connectionsRouter } from "@backend/modules/connections/connections.router";
import { windows } from "@backend/modules/connections/lib/windows.connections";
import { tellEndedLogins } from "@backend/modules/connections/services/ended.connections.service";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A Dhan account kept up to date from Dhan's API. Dhan itself is faked here:
// it answers the endpoints in the shapes a real Dhan account answered with
// (December 2026; see broker-parsers/src/dhan/api.ts), with made-up data.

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
const APP = {
	clientId: CLIENT,
	apiKey: "dhan-key-ABCD",
	apiSecret: "dhan-secret-very-private",
};
// A second family member: their own Dhan client and their own API key.
const SUNITA_CLIENT = "1000000002";
const SUNITA_APP = {
	clientId: SUNITA_CLIENT,
	apiKey: "dhan-key-WXYZ",
	apiSecret: "sunita-secret-also-private",
};

interface Book {
	fills: Record<string, unknown>[];
	ledger: Record<string, unknown>[];
	holdings: Record<string, unknown>[];
}

/** What the fake Dhan holds and how it behaves. */
interface FakeDhan extends Book {
	/** Who Dhan says logged in; by default the client whose key started the login. */
	loginAs: string | null;
	tokenGood: boolean;
	/** Other clients' books, by client ID. */
	others: Record<string, Book>;
	calls: string[];
}

// Anil's second Dhan account (his HUF's, say): another client, another key.
const HUF_CLIENT = "1000000003";
const HUF_APP = {
	clientId: HUF_CLIENT,
	apiKey: "dhan-key-HUF1",
	apiSecret: "huf-secret-private",
};

const APPS = [APP, SUNITA_APP, HUF_APP];

const fill = (
	date: string,
	id: string,
	over: Record<string, unknown> = {},
) => ({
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
	exchangeTime: `${date}T09:15:03`,
	createTime: "NA",
	orderType: null,
	...over,
});

const dhanDay = (date: string) =>
	new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
		month: "short",
		day: "2-digit",
		year: "numeric",
		timeZone: "UTC",
	});

// Dhan's real ledger: the short kind in `narration`, the sentence in `voucherdesc`.
const line = (
	date: string,
	kind: string,
	words: string,
	debit: string,
	credit: string,
	runbal: string,
) => ({
	narration: kind,
	voucherdate: dhanDay(date),
	exchange: "NSE_CASH",
	voucherdesc: words,
	vouchernumber: `${date}-${kind}`,
	debit,
	credit,
	runbal,
});

const toIso = (s: unknown) =>
	new Date(`${String(s)} UTC`).toISOString().slice(0, 10);

function fakeDhan(state: FakeDhan) {
	const json = (body: unknown, status = 200) =>
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		});
	setDhanFetchForTests(async (url, init) => {
		const u = new URL(url);
		const headers = new Headers(init.headers);
		state.calls.push(`${init.method} ${u.pathname}`);
		if (u.host === "auth.dhan.co") {
			const app = APPS.find((a) => a.apiKey === headers.get("app_id"));
			if (!app || headers.get("app_secret") !== app.apiSecret)
				return json(
					{
						errorType: "Auth",
						errorCode: "DH-901",
						errorMessage: "Invalid app credentials",
					},
					401,
				);
			if (u.pathname === "/app/generate-consent")
				return json({
					consentAppId: "consent-1",
					consentAppStatus: "GENERATED",
					status: "success",
				});
			if (u.pathname === "/app/consumeApp-consent") {
				const who = state.loginAs ?? app.clientId;
				return json({
					dhanClientId: who,
					dhanClientName: who === SUNITA_CLIENT ? "SUNITA DEMO" : "ANIL DEMO",
					accessToken: `dhan-access-token-${who}`,
					expiryTime: "2099-01-01T09:00:00.000",
				});
			}
		}
		const client = headers.get("client-id") ?? "";
		if (
			!state.tokenGood ||
			headers.get("access-token") !== `dhan-access-token-${client}`
		)
			return json(
				{
					errorType: "Invalid_Authentication",
					errorCode: "DH-901",
					errorMessage:
						"Client ID or user generated access token is invalid or expired.",
				},
				401,
			);
		const book: Book | undefined =
			client === CLIENT ? state : state.others[client];
		if (!book)
			return json(
				{
					errorType: "Invalid_Authentication",
					errorCode: "DH-901",
					errorMessage: "Unknown client",
				},
				401,
			);
		if (u.pathname === "/v2/holdings") return json(book.holdings);
		const trades = /^\/v2\/trades\/([\d-]+)\/([\d-]+)\/(\d+)$/.exec(u.pathname);
		if (trades) {
			const [, from = "", to = "", page] = trades;
			if (page !== "0") return json([]);
			return json(
				book.fills.filter((f) => {
					const d = String(f.exchangeTime).slice(0, 10);
					return d >= from && d <= to;
				}),
			);
		}
		if (u.pathname === "/v2/ledger") {
			const from = u.searchParams.get("from-date") ?? "";
			const to = u.searchParams.get("to-date") ?? "";
			// As Dhan does: newest first, then the closing and opening balances
			// with the amount in `credit` and runbal "0".
			const lines = book.ledger.filter(
				(l) => toIso(l.voucherdate) >= from && toIso(l.voucherdate) <= to,
			);
			const before = book.ledger
				.filter((l) => toIso(l.voucherdate) < from)
				.at(-1);
			const opening = before ? String(before.runbal) : "0";
			const closing = lines.length ? String(lines.at(-1)?.runbal) : opening;
			const marker = (kind: string, date: string, amount: string) => ({
				narration: kind,
				voucherdate: dhanDay(date),
				exchange: "",
				voucherdesc: kind,
				vouchernumber: "",
				debit: "0.00",
				credit: amount,
				runbal: "0",
			});
			return json([
				...[...lines].reverse(),
				marker("CLOSING BALANCE", to, closing),
				marker("OPENING BALANCE", from, opening),
			]);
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
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		holderId = (await anil.portfolio.createPerson({ displayName: "Anil" })).id;
		dhan = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "dhan",
				label: "Anil Dhan",
			})
		).id;
		unfix = useFixedToday("2026-12-05");
		state = {
			loginAs: null,
			tokenGood: true,
			others: {},
			fills: [
				// An older fill with Dhan's own trade number…
				fill("2026-11-13", "50012345"),
				// …and a newer one Dhan only gives per order (trade number "0", average price).
				fill("2026-11-20", "0", {
					orderId: "52261120778",
					transactionType: "SELL",
					tradedQuantity: 4,
					tradedPrice: 1500,
				}),
				// A bonus credited: price 0, no order. Not a purchase.
				fill("2026-11-24", "0", {
					orderId: "0",
					exchangeOrderId: "0",
					tradedPrice: 0,
					tradedQuantity: 6,
					exchangeTime: "2026-11-24T00:00:00",
				}),
				// Futures: not tracked.
				fill("2026-11-21", "777", { exchangeSegment: "NSE_FNO", isin: "" }),
			],
			ledger: [
				line(
					"2026-11-03",
					"Funds Deposited",
					"Money added to your Trading Account",
					"0.00",
					"25000.0",
					"25000.0",
				),
				line(
					"2026-11-14",
					"Trades Executed",
					"Trades Executed for the Day in Equity Cash",
					"14519.50",
					"0.00",
					"10480.5",
				),
				line(
					"2026-11-21",
					"Trades Executed",
					"Trades Executed for the Day in Equity Cash",
					"0.00",
					"5990.2",
					"16470.70000000001",
				),
				line(
					"2026-11-22",
					"DP Transaction Charges",
					"Charges for Sell / Pledge / Unpledge in your Demat Account",
					"14.75",
					"0.00",
					"16455.95",
				),
				line(
					"2026-11-25",
					"Funds Withdrawal",
					"Money withdrawn to your Bank Account",
					"5000.0",
					"0.00",
					"11455.95",
				),
			],
			holdings: [
				{
					exchange: "ALL",
					tradingSymbol: "INFY",
					securityId: "1594",
					isin: "INE009A01021",
					totalQty: 6,
					dpQty: 6,
					t1Qty: 0,
					avgCostPrice: 1450.5,
					lastTradedPrice: 1510,
				},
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
		await anil.connections.save({ accountId: dhan, ...APP });
		const { loginUrl } = await anil.connections.startLogin({
			accountId: dhan,
		});
		expect(loginUrl).toBe(
			"https://auth.dhan.co/login/consentApp-login?consentAppId=consent-1",
		);
		return anil.connections.finishLogin({
			accountId: dhan,
			tokenId: "token-from-redirect",
		});
	}

	it("is offered on Dhan accounts only, with the redirect URL to give Dhan", async () => {
		const status = await anil.connections.status({ accountId: dhan });
		expect(status).toMatchObject({
			available: true,
			state: "not_set_up",
			canManage: true,
			canSync: true,
		});
		expect(status.redirectUrl).toBe(
			`http://localhost:5174/accounts/${dhan}/connect`,
		);

		const zerodha = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Z",
			})
		).id;
		expect(
			(await anil.connections.status({ accountId: zerodha })).available,
		).toBe(false);
		await expect(
			anil.connections.save({ accountId: zerodha, ...APP }),
		).rejects.toMatchObject({ status: 400 });
	});

	it("keeps the key, secret and token sealed, and never sends them back", async () => {
		await connect();
		const row = await db.brokerConnections.findBy({ accountId: dhan });
		for (const sealed of [
			row.apiKeySealed,
			row.apiSecretSealed,
			row.accessTokenSealed,
		]) {
			expect(sealed).toMatch(/^v1:/);
			expect(sealed).not.toContain("dhan-");
		}
		const status = await anil.connections.status({ accountId: dhan });
		expect(status).toMatchObject({
			state: "connected",
			clientId: CLIENT,
			apiKeyEnding: "ABCD",
			loggedInAs: "ANIL DEMO",
		});
		expect(JSON.stringify(status)).not.toMatch(
			/secret|dhan-access-token|dhan-key/,
		);
	});

	it("lets only owners set up and log in; editors can sync; viewers only look", async () => {
		const ramesh = await signUp();
		const priya = await signUp();
		const stranger = await signUp();
		await anil.access.grant({
			target: { accountId: dhan },
			email: ramesh.email,
			level: "edit",
		});
		await anil.access.grant({
			target: { accountId: dhan },
			email: priya.email,
			level: "view",
		});

		await expect(
			ramesh.connections.save({ accountId: dhan, ...APP }),
		).rejects.toMatchObject({ status: 403 });
		await expect(
			stranger.connections.status({ accountId: dhan }),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			stranger.connections.save({ accountId: dhan, ...APP }),
		).rejects.toMatchObject({ status: 404 });

		await connect();
		await expect(
			ramesh.connections.startLogin({ accountId: dhan }),
		).rejects.toMatchObject({ status: 403 });
		await expect(
			ramesh.connections.disconnect({ accountId: dhan }),
		).rejects.toMatchObject({ status: 403 });
		expect(await priya.connections.status({ accountId: dhan })).toMatchObject({
			canManage: false,
			canSync: false,
		});
		await expect(
			priya.connections.sync({ accountId: dhan }),
		).rejects.toMatchObject({ status: 403 });

		const result = await ramesh.connections.sync({ accountId: dhan });
		expect(result.ok).toBe(true);
	});

	it("finishes a login only for the person who started it, and only as the right Dhan client", async () => {
		const sunita = await signUp();
		await anil.access.grant({
			target: { accountId: dhan },
			email: sunita.email,
			level: "owner",
		});
		await anil.connections.save({ accountId: dhan, ...APP });
		await anil.connections.startLogin({ accountId: dhan });

		await expect(
			sunita.connections.finishLogin({
				accountId: dhan,
				tokenId: "token-from-redirect",
			}),
		).rejects.toMatchObject({ data: { code: "login_expired" } });

		state.loginAs = "2000000002";
		await expect(
			anil.connections.finishLogin({
				accountId: dhan,
				tokenId: "token-from-redirect",
			}),
		).rejects.toMatchObject({ data: { code: "wrong_client" } });
		expect((await anil.connections.status({ accountId: dhan })).state).toBe(
			"needs_login",
		);

		// A wrong secret: Dhan refuses to start a login.
		await anil.connections.save({
			accountId: dhan,
			...APP,
			apiSecret: "wrong-secret",
		});
		await expect(
			anil.connections.startLogin({ accountId: dhan }),
		).rejects.toMatchObject({
			data: { code: "broker_login" },
		});
	});

	it("brings in trades, the ledger and holdings like statements, and adds nothing the second time", async () => {
		await connect();
		const result = await anil.connections.sync({ accountId: dhan });
		expect(result).toMatchObject({
			ok: true,
			from: "2020-01-01",
			to: "2026-12-05",
			trades: { added: 2, duplicates: 0, questions: 0, problem: null },
			ledger: { added: 5, duplicates: 0, questions: 0, problem: null },
			holdings: { added: 1, problem: null },
			skipped: { NSE_FNO: 1, SHARE_CREDIT: 1 },
		});

		const trades = await db.trades
			.where({ accountId: dhan, isLive: true })
			.order("tradeDate")
			.select("side", "quantity", "price");
		expect(
			trades.map((t) => [t.side, Number(t.quantity), Number(t.price)]),
		).toEqual([
			["buy", 10, 1450.5],
			["sell", 4, 1500],
		]);
		const flows = await db.cashFlows
			.where({ accountId: dhan, isLive: true })
			.order("flowDate")
			.select("classification", "amount");
		expect(flows.map((f) => [f.classification, Number(f.amount)])).toEqual([
			["external_deposit", 25000],
			["trade_settlement", -14519.5],
			["trade_settlement", 5990.2],
			["charge", -14.75],
			["external_withdrawal", -5000],
		]);
		const raw = await db.rawTrades
			.where({ accountId: dhan })
			.select("brokerTradeId", "brokerSymbol", "charges");
		expect(raw.map((r) => r.brokerTradeId).sort()).toEqual([
			"NSE_EQ:50012345",
			"NSE_EQ:order:52261120778",
		]);
		expect(raw[0]?.brokerSymbol).toBe("INFY");
		expect(
			raw.find((r) => r.brokerTradeId === "NSE_EQ:50012345")?.charges,
		).toEqual({ total: "14.5" });

		// Each part shows in Statements, from Dhan, with the API's answer kept verbatim.
		const uploads = await anil.imports.list({ accountId: dhan });
		expect(uploads.map((u) => u.kind).sort()).toEqual([
			"holdings",
			"ledger",
			"tradebook",
		]);
		const batch = await db.importBatches
			.where({ accountId: dhan, kind: "tradebook" })
			.take();
		expect(batch.broker).toBe("dhan");
		const stored = await db.importFiles
			.find(batch.importFileId as string)
			.select("content");
		expect(
			JSON.parse(openBytes(stored.content).toString()).trades,
		).toHaveLength(4);

		const status = await anil.connections.status({ accountId: dhan });
		expect(status).toMatchObject({
			syncedThrough: "2026-12-05",
			syncing: false,
			lastSync: { ok: true },
		});

		// Next sync reads from a week before the last, and finds nothing new.
		state.calls = [];
		const again = await anil.connections.sync({ accountId: dhan });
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

	it("connects any number of accounts, at one broker or several, for each family member, from one login", async () => {
		const sunitaId = (
			await anil.portfolio.createPerson({ displayName: "Sunita" })
		).id;
		const sunitaDhan = (
			await anil.portfolio.createAccount({
				personId: sunitaId,
				broker: "dhan",
				label: "Sunita Dhan",
			})
		).id;
		state.others[SUNITA_CLIENT] = {
			fills: [
				fill("2026-11-18", "60000001", {
					customSymbol: "TCS",
					securityId: "11536",
					isin: "INE467B01029",
					tradedPrice: 4100,
				}),
			],
			ledger: [
				line(
					"2026-11-17",
					"Funds Deposited",
					"Money added to your Trading Account",
					"0.00",
					"50000.0",
					"50000.0",
				),
			],
			holdings: [],
		};

		await connect();
		await anil.connections.save({ accountId: sunitaDhan, ...SUNITA_APP });
		await anil.connections.startLogin({ accountId: sunitaDhan });
		expect(
			await anil.connections.finishLogin({
				accountId: sunitaDhan,
				tokenId: "her-token",
			}),
		).toMatchObject({
			loggedInAs: "SUNITA DEMO",
		});

		const mine = await anil.connections.sync({ accountId: dhan });
		const hers = await anil.connections.sync({ accountId: sunitaDhan });
		expect(mine).toMatchObject({ ok: true, trades: { added: 2 } });
		expect(hers).toMatchObject({
			ok: true,
			trades: { added: 1 },
			ledger: { added: 1, questions: 0 },
		});
		expect(
			await db.trades.where({ accountId: dhan, isLive: true }).count(),
		).toBe(2);
		expect(
			await db.trades.where({ accountId: sunitaDhan, isLive: true }).count(),
		).toBe(1);
		expect(
			await anil.connections.status({ accountId: sunitaDhan }),
		).toMatchObject({
			clientId: SUNITA_CLIENT,
			apiKeyEnding: "WXYZ",
			state: "connected",
		});

		// A second Dhan account for Anil himself, and a Zerodha one beside them.
		state.others[HUF_CLIENT] = { fills: [], ledger: [], holdings: [] };
		const huf = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "dhan",
				label: "Anil HUF Dhan",
			})
		).id;
		const zerodha = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
		await anil.connections.save({ accountId: huf, ...HUF_APP });
		await anil.connections.startLogin({ accountId: huf });
		await anil.connections.finishLogin({
			accountId: huf,
			tokenId: "huf-token",
		});
		expect(await anil.connections.sync({ accountId: huf })).toMatchObject({
			ok: true,
			message: "Nothing new from Dhan.",
		});

		const all = await Promise.all(
			[dhan, sunitaDhan, huf, zerodha].map((accountId) =>
				anil.connections.status({ accountId }),
			),
		);
		expect(
			all.map((c) => [c.broker, c.available, c.state, c.clientId]),
		).toEqual([
			["dhan", true, "connected", CLIENT],
			["dhan", true, "connected", SUNITA_CLIENT],
			["dhan", true, "connected", HUF_CLIENT],
			// Zerodha has no connector yet: its statements are uploaded.
			["zerodha", false, "not_set_up", null],
		]);
		await expect(
			anil.connections.save({ accountId: zerodha, ...APP }),
		).rejects.toMatchObject({ status: 400 });
	});

	it("won't connect one Dhan client to two Kosh accounts, which would bring everything in twice", async () => {
		await connect();
		const again = (
			await anil.portfolio.createAccount({
				personId: holderId,
				broker: "dhan",
				label: "Anil Dhan (again)",
			})
		).id;
		await expect(
			anil.connections.save({ accountId: again, ...APP }),
		).rejects.toMatchObject({
			status: 409,
			data: { code: "client_elsewhere" },
		});

		// Set up as another client, but logged in to Dhan as the one already connected.
		const ramesh = await signUp();
		const rameshId = (
			await ramesh.portfolio.createPerson({ displayName: "Ramesh" })
		).id;
		const theirs = (
			await ramesh.portfolio.createAccount({
				personId: rameshId,
				broker: "dhan",
				label: "Ramesh Dhan",
			})
		).id;
		await ramesh.connections.save({ accountId: theirs, ...SUNITA_APP });
		await ramesh.connections.startLogin({ accountId: theirs });
		state.loginAs = CLIENT;
		await expect(
			ramesh.connections.finishLogin({
				accountId: theirs,
				tokenId: "token-from-redirect",
			}),
		).rejects.toMatchObject({
			data: { code: "wrong_client" },
		});

		// Once the first is disconnected, the client can be connected elsewhere.
		state.loginAs = null;
		await anil.connections.disconnect({ accountId: dhan });
		await anil.connections.save({ accountId: again, ...APP });
		await anil.connections.startLogin({ accountId: again });
		await expect(
			anil.connections.finishLogin({
				accountId: again,
				tokenId: "token-from-redirect",
			}),
		).resolves.toMatchObject({
			loggedInAs: "ANIL DEMO",
		});
	});

	it("can be undone like an upload", async () => {
		await connect();
		await anil.connections.sync({ accountId: dhan });
		const batch = await db.importBatches
			.where({ accountId: dhan, kind: "tradebook" })
			.take();
		await anil.imports.undo({ batchId: batch.id });
		expect(
			await db.trades.where({ accountId: dhan, isLive: true }).count(),
		).toBe(0);
	});

	it("leaves out a ledger that doesn't add up, keeps the rest, and tries it again next time", async () => {
		await connect();
		state.ledger.splice(1, 1); // a missing line breaks the running balance
		const result = await anil.connections.sync({ accountId: dhan });
		expect(result.ok).toBe(false);
		expect(result.ledger?.problem).toMatch(/didn’t add up/);
		expect(result.trades?.added).toBe(2);
		expect(await db.rawLedgerLines.where({ accountId: dhan }).count()).toBe(0);
		expect(
			(await anil.connections.status({ accountId: dhan })).syncedThrough,
		).toBeNull();
	});

	it("asks for a new login when Dhan refuses the token", async () => {
		await connect();
		state.tokenGood = false;
		const result = await anil.connections.sync({ accountId: dhan });
		expect(result).toMatchObject({
			ok: false,
			message: expect.stringMatching(/log in to Dhan again/),
		});
		expect((await anil.connections.status({ accountId: dhan })).state).toBe(
			"needs_login",
		);
		await expect(
			anil.connections.sync({ accountId: dhan }),
		).rejects.toMatchObject({
			data: { code: "broker_login" },
		});
	});

	it("asks the owners to log in again once a login runs out, once per login", async () => {
		const ramesh = await signUp();
		const sunita = await signUp();
		await anil.access.grant({
			target: { accountId: dhan },
			email: ramesh.email,
			level: "edit",
		});
		await anil.access.grant({
			target: { personId: holderId },
			email: sunita.email,
			level: "owner",
		});
		await db.accessGrants
			.where({ userId: sunita.id })
			.update({ needsConfirmation: false });
		await connect();
		const told = () =>
			vi
				.mocked(tbus.publish)
				.mock.calls.map(([event]) =>
					typeof event === "object" && event !== null && "data" in event
						? event.data
						: null,
				)
				.filter(
					(
						m,
					): m is {
						userId: string;
						kind: string;
						title: string;
						path: string;
					} =>
						typeof m === "object" &&
						m !== null &&
						"kind" in m &&
						m.kind === "broker_login_ended",
				);

		// Still good: nobody is told.
		expect(await tellEndedLogins()).toBe(0);

		// Dhan's day-long login ran out and was not renewed.
		const row = await db.brokerConnections.findBy({ accountId: dhan });
		const later = (row.tokenExpiresAt as number) + 60_000;
		expect(await tellEndedLogins(later)).toBe(1);
		expect(
			told()
				.map((m) => m.userId)
				.sort(),
		).toEqual([anil.id, sunita.id].sort());
		expect(told()[0]).toMatchObject({
			title: "Log in to Dhan again for Anil Dhan",
			path: `/accounts/${dhan}?tab=statements`,
		});
		// Told once.
		expect(await tellEndedLogins(later + 3_600_000)).toBe(0);

		// A new login, refused by Dhan before its time: told again.
		await connect();
		state.tokenGood = false;
		await anil.connections.sync({ accountId: dhan });
		expect(await tellEndedLogins(Date.now() + 60_000)).toBe(1);
		expect(told()).toHaveLength(4);

		// Disconnected: never told.
		await anil.connections.disconnect({ accountId: dhan });
		await db.brokerConnections
			.where({ accountId: dhan })
			.update({ loginEndToldAt: null });
		expect(await tellEndedLogins(Date.now() + 60_000)).toBe(0);
	});

	it("forgets the key and login on disconnect, keeping what was brought in", async () => {
		await connect();
		await anil.connections.sync({ accountId: dhan });
		await anil.connections.disconnect({ accountId: dhan });
		const row = await db.brokerConnections.findBy({ accountId: dhan });
		expect([
			row.apiKeySealed,
			row.apiSecretSealed,
			row.accessTokenSealed,
		]).toEqual([null, null, null]);
		expect((await anil.connections.status({ accountId: dhan })).state).toBe(
			"not_set_up",
		);
		expect(
			await db.trades.where({ accountId: dhan, isLive: true }).count(),
		).toBe(2);
	});
});

describe("Dhan sync windows", () => {
	it("cover the span in year-long pieces, oldest first", () => {
		expect(windows("2024-01-01", "2026-04-15", 365)).toEqual([
			{ from: "2024-01-01", to: "2024-12-30" },
			{ from: "2024-12-31", to: "2025-12-30" },
			{ from: "2025-12-31", to: "2026-04-15" },
		]);
		expect(windows("2026-12-05", "2026-12-05", 365)).toEqual([
			{ from: "2026-12-05", to: "2026-12-05" },
		]);
	});
});
