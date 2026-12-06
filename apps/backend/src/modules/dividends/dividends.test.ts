import { db } from "@backend/db/db";
import { dividendsRouter } from "@backend/modules/dividends/dividends.router";
import { settleDividends } from "@backend/modules/dividends/services/dividends.service";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useMarketFetcher } from "@backend/modules/market-data/services/fetcher.market";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import {
	type Announcement,
	fakeExchange,
	syncCorporateActions,
} from "@backend/test/utils/corporate_actions.utils";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Dividends.
//
//   2 Jan 2024  Anil buys 100 ALPHAX at ₹500
//   3 Jun 2024  ALPHAX goes ex-bonus 1:1 — he holds 200 (NSE's prices confirm it)
//   1 Jul 2024  he buys 50 more at ₹290 — he holds 250
//   1 Aug 2024  ALPHAX goes ex-dividend, ₹5 a share: ₹1,250 is due to him,
//               paid to his bank — no statement Kosh reads will ever show it
//   "today" is 1 Jan 2025; ALPHAX closed at ₹300.
//
// Returns count the ₹1,250 on 1 Aug whatever reached the bank; what did is
// his own record, kept beside it.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	id: context.user.id,
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	money: createRouterClient(moneyRouter, { context }),
	dividends: createRouterClient(dividendsRouter, { context }),
});
type Person = ReturnType<typeof as>;
async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

const ALPHAX = "INE001A01011";
const tradebook = (rows: string[]) =>
	[
		"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
		...rows,
	].join("\n");
const trade = (id: string, date: string, quantity: number, price: number) =>
	`ALPHAX,${ALPHAX},${date},NSE,EQ,EQ,buy,false,${quantity},${price},${id},O${id},${date}T10:00:00`;
const file = (accountId: string, fileName: string, text: string) => ({
	accountId,
	fileName,
	contentBase64: Buffer.from(text).toString("base64"),
});
const announced = (subject: string, exDate: string): Announcement => ({
	symbol: "ALPHAX",
	isin: ALPHAX,
	subject,
	exDate,
});
const BONUS = announced(" Bonus 1:1", "03-Jun-2024");
const DIVIDEND = announced("Dividend - Rs 5 Per Share", "01-Aug-2024");

let announcements: Announcement[];

describe("Dividends", () => {
	let anil: Person;
	let holder: string;
	let account: string;
	let restoreFetcher: () => void;
	let unfix: () => void;

	const here = () => ({ scope: { kind: "account" as const, id: account } });
	const due = async () =>
		(await anil.dividends.list({ accountId: account })).dividends[0];

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		restoreFetcher = useMarketFetcher(fakeExchange(() => announcements));
		announcements = [
			BONUS,
			announced("Annual General Meeting", "10-Jul-2024"),
			DIVIDEND,
		];
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		holder = (await anil.portfolio.createPerson({ displayName: "Anil" })).id;
		account = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Zerodha",
			})
		).id;
		await anil.imports.apply(
			file(
				account,
				"tb.csv",
				tradebook([
					trade("T1", "2024-01-02", 100, 500),
					trade("T2", "2024-07-01", 50, 290),
				]),
			),
		);
		const alphax = (
			await db.instruments.where({ isin: ALPHAX }).select("id").take()
		).id;
		// As the price sync would have left it: listed on NSE, priced from the first trade.
		await db.instruments
			.where({ id: alphax })
			.update({ priceSource: "nse", trackedSince: "2024-01-02" });
		await db.priceBars.createMany(
			[
				["2024-01-02", 500],
				["2024-05-31", 560],
				["2024-06-03", 280],
				["2024-12-31", 300],
			].map(([barDate, close]) => ({
				instrumentId: alphax,
				barDate: String(barDate),
				close: String(close),
				source: "nse",
			})),
		);
		// The series cache, not the market's prices version: that row is shared by
		// every test file running at once, and a write here holds it until the test ends.
		clearSeriesCache();
	});
	afterEach(() => {
		restoreFetcher();
		unfix();
	});

	it("works out what was due from the announcement and the shares held going into the ex-date", async () => {
		await syncCorporateActions();
		const list = await anil.dividends.list({ accountId: account });
		expect(list).toMatchObject({
			counted: { count: 1, total: "1250.00" },
			open: { count: 1, total: "1250.00" },
			received: { count: 0, total: "0.00" },
			followUp: { count: 0, total: "0.00" },
		});
		expect(list.dividends).toEqual([
			expect.objectContaining({
				symbol: "ALPHAX",
				exDate: "2024-08-01",
				quantity: "250", // 100 × 2 after the bonus, + 50
				amountPerShare: "5",
				amount: "1250.00",
				counted: true,
				state: "open",
				receivedOn: null,
				receivedAmount: null,
				bankReference: null,
				difference: null,
				source: "feed",
				announcement: "Dividend - Rs 5 Per Share",
			}),
		]);
		// Running it again changes nothing.
		expect(await settleDividends()).toBe(0);
	});

	it("counts it in the return on the ex-date at the announced amount — whatever reached the bank", async () => {
		announcements = [BONUS];
		await syncCorporateActions();
		const before = await anil.money.returns(here());
		announcements = [BONUS, DIVIDEND];
		await syncCorporateActions();
		const after = await anil.money.returns(here());

		expect(after.value).toBe(before.value); // it went to his bank, not into the account
		expect(after.moved.dividends).toBe("1250.00");
		expect(after.moved.dividendsToBank).toBe("1250.00");
		expect(
			Number(after.moved.takenOut) - Number(before.moved.takenOut),
		).toBeCloseTo(1250, 2);
		const m = after.moved;
		expect(
			Number(m.opening) +
				Number(m.putIn) -
				Number(m.takenOut) +
				Number(m.priceGains) +
				Number(m.dividends) +
				Number(m.interest) -
				Number(m.fees),
		).toBeCloseTo(Number(m.closing), 2);
		expect(after.xirr as number).toBeGreaterThan(before.xirr as number);
		expect(after.trail.flows).toContainEqual(
			expect.objectContaining({
				date: "2024-08-01",
				amount: "1250.00",
				what: "Dividend, paid to the holder’s bank",
			}),
		);
		const [holding] = (await anil.money.holdings(here())).holdings;
		expect(Number(holding?.gain)).toBeCloseTo(
			250 * 300 + 1250 - (100 * 500 + 50 * 290),
			2,
		);

		// ₹1,125 reached the bank on 20 Aug (tax deducted at source): recorded, followed up — returns unchanged.
		const dividend = await due();
		await anil.dividends.receipt({
			dividendId: dividend?.id as string,
			receivedAmount: "1125",
			receivedOn: "2024-08-20",
			bankReference: "NEFT-AXIS-0042",
		});
		const recorded = await anil.money.returns(here());
		expect([recorded.value, recorded.xirr, recorded.moved.dividends]).toEqual([
			after.value,
			after.xirr,
			"1250.00",
		]);
		const list = await anil.dividends.list({ accountId: account });
		expect(list.dividends[0]).toMatchObject({
			amount: "1250.00",
			state: "received",
			receivedOn: "2024-08-20",
			receivedAmount: "1125.00",
			bankReference: "NEFT-AXIS-0042",
			difference: "-125.00",
		});
		expect(list.followUp).toEqual({ count: 1, total: "-125.00" });

		// "It hasn't come" is something to chase, not a reason to stop counting it.
		await anil.dividends.missing({ dividendId: dividend?.id as string });
		expect((await anil.money.returns(here())).moved.dividends).toBe("1250.00");
		expect(
			(await anil.dividends.list({ accountId: account })).followUp,
		).toEqual({ count: 1, total: "-1250.00" });
	});

	it("is marked as arrived in one go, and can be cleared again", async () => {
		await syncCorporateActions();
		expect(await anil.dividends.received({ accountId: account })).toEqual({
			marked: 1,
		});
		expect(await due()).toMatchObject({
			state: "received",
			receivedAmount: "1250.00",
			receivedOn: null,
			difference: "0.00",
		});
		expect(
			(await anil.dividends.list({ accountId: account })).followUp.count,
		).toBe(0);
		await anil.dividends.reopen({ dividendId: (await due())?.id as string });
		expect(await due()).toMatchObject({
			state: "open",
			receivedAmount: null,
			bankReference: null,
		});
	});

	it("will not take a receipt before the ex-date, or one that has not happened yet", async () => {
		await syncCorporateActions();
		const dividendId = (await due())?.id as string;
		const receipt = { dividendId, receivedAmount: "1250" };
		await expect(
			anil.dividends.receipt({ ...receipt, receivedOn: "2024-07-31" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			anil.dividends.receipt({ ...receipt, receivedOn: "2025-02-01" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("follows the holdings, and keeps what was recorded of the bank", async () => {
		await syncCorporateActions();
		const dividendId = (await due())?.id as string;
		await anil.dividends.receipt({
			dividendId,
			receivedAmount: "1250",
			receivedOn: "2024-08-05",
		});

		// More shares bought before the ex-date: more was due.
		const { batchId } = await anil.imports.apply(
			file(
				account,
				"more.csv",
				tradebook([trade("T3", "2024-07-15", 10, 300)]),
			),
		);
		expect(await due()).toMatchObject({
			quantity: "260",
			amount: "1300.00",
			receivedAmount: "1250.00",
			difference: "-50.00",
		});

		// That upload undone: back as it was, the record kept.
		await anil.imports.undo({ batchId });
		expect(await due()).toMatchObject({
			id: dividendId,
			amount: "1250.00",
			receivedAmount: "1250.00",
			difference: "0.00",
		});
	});

	it("can be seen by anyone who sees the account, and recorded only by those who can edit it", async () => {
		await syncCorporateActions();
		const sunita = await signUp();
		const stranger = await signUp();
		await anil.access.grant({
			target: { accountId: account },
			email: sunita.email,
			level: "view",
		});

		const seen = await sunita.dividends.list({ accountId: account });
		const dividendId = seen.dividends[0]?.id as string;
		expect(seen.canAnswer).toBe(false);
		expect(seen.dividends).toHaveLength(1);
		await expect(
			sunita.dividends.received({ accountId: account }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			sunita.dividends.receipt({
				dividendId,
				receivedAmount: "1",
				receivedOn: "2024-08-02",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		await expect(
			stranger.dividends.list({ accountId: account }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		await expect(
			stranger.dividends.reopen({ dividendId }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});
