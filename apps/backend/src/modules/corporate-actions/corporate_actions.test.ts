import { db } from "@backend/db/db";
import { corporateActionsRouter } from "@backend/modules/corporate-actions/corporate_actions.router";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useMarketFetcher } from "@backend/modules/market-data/services/fetcher.market";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { questionsRouter } from "@backend/modules/questions/questions.router";
import { defaultContext } from "@backend/test/setup";
import {
	type Announcement,
	fakeExchange,
	signUpSuperadmin,
	syncCorporateActions,
} from "@backend/test/utils/corporate_actions.utils";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Splits, bonuses, mergers: decided once, for everyone who held the share,
// and applied by themselves only when two sources agree.
//
//   2 Jan 2024  Anil buys 100 ALPHAX at ₹500
//   3 Jun 2024  ALPHAX goes ex-bonus 1:1 — one share becomes two, the price halves
//   1 Jul 2024  he buys 50 more at ₹290 (these are already post-bonus shares)
//   "today" is 1 Jan 2025; ALPHAX closed at ₹300.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	id: context.user.id,
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	questions: createRouterClient(questionsRouter, { context }),
	money: createRouterClient(moneyRouter, { context }),
	actions: createRouterClient(corporateActionsRouter, { context }),
});
type Person = ReturnType<typeof as>;
async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

const ALPHAX = "INETH1A01011";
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
const holdingsFile = (rows: string[]) =>
	[
		"Equity Holdings Statement as on 2024-12-31,,,,",
		"Symbol,ISIN,Sector,Quantity Available,Average Price",
		...rows,
	].join("\n");
/** A ledger: ₹50,000 in, 100 ALPHAX paid for, then a DP charge for selling ALPHAX on `day`. */
const saleWithoutTrade = (day: string) =>
	[
		"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
		"Opening Balance,,,,,,0.000000",
		"Funds added using UPI with transaction ID UTR0009,2024-07-01,NSE-EQ - Z,Bank Receipts,0.000000,50000.000000,50000.000000",
		"Net settlement for Equity with settlement number: 2024125,2024-07-02,NSE-EQ - Z,Book Voucher,50000.000000,0.000000,0.000000",
		`DP Charges for Sale of ALPHAX on ${day.split("-").reverse().join("/")},${day},NSE-EQ - Z,Journal Entry,15.340000,0.000000,-15.340000`,
	].join("\n");
const announced = (subject: string, exDate: string): Announcement => ({
	symbol: "ALPHAX",
	isin: ALPHAX,
	subject,
	exDate,
});

let announcements: Announcement[];

describe("Corporate actions", () => {
	let anil: Person;
	let holder: string;
	let account: string;
	let alphax: string;
	let restoreFetcher: () => void;
	let unfix: () => void;

	const holding = async (
		who: Person = anil,
		accountId: string = account,
		symbol = "ALPHAX",
	) =>
		(
			await who.money.holdings({
				scope: { kind: "account", id: accountId },
				period: "all",
			})
		).holdings.find((h) => h.symbol === symbol);
	const bars = async (instrumentId: string, closes: [string, number][]) => {
		await db.priceBars.createMany(
			closes.map(([barDate, close]) => ({
				instrumentId,
				barDate,
				close: String(close),
				source: "nse",
			})),
		);
		// The series cache, not the market's prices version: that row is shared by
		// every test file running at once, and a write here holds it until the test ends.
		clearSeriesCache();
	};

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		restoreFetcher = useMarketFetcher(fakeExchange(() => announcements));
		announcements = [
			announced(" Bonus 1:1", "03-Jun-2024"),
			announced("Annual General Meeting", "10-Jul-2024"),
			announced("Dividend - Rs 5 Per Share", "01-Aug-2024"),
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
		alphax = (await db.instruments.where({ isin: ALPHAX }).select("id").take())
			.id;
		// As the price sync would have left it: listed on NSE, priced from the first trade.
		await db.instruments
			.where({ id: alphax })
			.update({ priceSource: "nse", trackedSince: "2024-01-02" });
		await bars(alphax, [
			["2024-01-02", 500],
			["2024-12-31", 300],
		]);
	});
	afterEach(() => {
		restoreFetcher();
		unfix();
	});

	/** NSE's price file on either side of the ex-date: ₹560 → ₹280, the bonus's halving. */
	const pricesShowTheBonus = () =>
		bars(alphax, [
			["2024-05-31", 560],
			["2024-06-03", 280],
		]);

	it("without the bonus, the holding reads as half of what it is", async () => {
		expect(await holding()).toMatchObject({
			quantity: "150",
			value: "45000.00",
		});
	});

	it("applies a bonus once the announcement and NSE's prices agree — to the shares held on the ex-date only", async () => {
		await pricesShowTheBonus();
		expect(await syncCorporateActions()).toMatchObject({
			found: 2,
			applied: 1,
		}); // the bonus and the dividend
		// 100 became 200; the 50 bought in July were bought after the bonus.
		expect(await holding()).toMatchObject({
			quantity: "250",
			value: "75000.00",
		});
		expect(await anil.actions.forAccount({ accountId: account })).toEqual([
			expect.objectContaining({
				share: expect.objectContaining({ symbol: "ALPHAX" }),
				actionType: "bonus",
				exDate: "2024-06-03",
				state: "applies",
				quantityBefore: "100",
				quantityAfter: "200",
				sources: ["nse_feed", "nse_prices"],
			}),
		]);
		expect(await anil.questions.list({ accountId: account })).toEqual([]);

		// Fetching and checking again changes nothing.
		expect(await syncCorporateActions()).toMatchObject({
			found: 0,
			applied: 0,
		});
		expect((await holding())?.quantity).toBe("250");
	});

	it("puts every buy, action and dividend on the share's page, newest first", async () => {
		await pricesShowTheBonus();
		await syncCorporateActions();
		const { history } = await anil.money.script({
			scope: { kind: "account", id: account },
			period: "all",
			instrumentId: alphax,
		});
		expect(history.map((e) => [e.kind, e.date])).toEqual([
			["dividend", "2024-08-01"],
			["trade", "2024-07-01"],
			["action", "2024-06-03"],
			["trade", "2024-01-02"],
		]);
		expect(history[2]).toMatchObject({
			kind: "action",
			actionType: "bonus",
			state: "applies",
			quantityBefore: "100",
			quantityAfter: "200",
			other: null,
			direction: null,
			accountLabel: "Anil · Zerodha",
		});
		// ₹5 on the 250 held going into 1 August: the 200 from the bonus and the 50 bought in July.
		expect(history[0]).toMatchObject({
			kind: "dividend",
			quantity: "250",
			amountPerShare: "5",
			counted: true,
			state: "open",
		});
		expect(Number(history[0]?.kind === "dividend" && history[0].amount)).toBe(
			1250,
		);
	});

	it("holds back an action a broker's settled holdings statement disagrees with, whatever else agrees", async () => {
		await pricesShowTheBonus();
		// Six months on, the statement shows 150: the count without the bonus.
		await anil.imports.apply(
			file(
				account,
				"holdings.csv",
				holdingsFile([`ALPHAX,${ALPHAX},IT,150,300.00`]),
			),
		);
		await syncCorporateActions();
		expect((await holding())?.quantity).toBe("150");
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		const [item] = await boss.actions.review.list({ state: "review" });
		expect(item).toMatchObject({
			actionType: "bonus",
			stateReason: expect.stringMatching(/^A broker's records disagree: /),
		});
	});

	it("does not count an announcement alone: it waits for a second source or a superadmin", async () => {
		await syncCorporateActions();
		expect((await holding())?.quantity).toBe("150");
		const [waiting] = await anil.actions.forAccount({ accountId: account });
		expect(waiting).toMatchObject({
			state: "review",
			quantityBefore: "100",
			quantityAfter: "200",
			sources: ["nse_feed"],
		});

		// Nobody but a superadmin decides — not even the account's owner.
		await expect(
			anil.actions.review.list({ state: "review" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(await anil.actions.canReview()).toEqual({ canReview: false });
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		expect(await boss.actions.canReview()).toEqual({ canReview: true });
		const [item] = await boss.actions.review.list({ state: "review" });
		expect(item).toMatchObject({
			actionType: "bonus",
			stateReason: "Waiting for a second source",
			confirmations: [{ source: "nse_feed" }],
			accountsHolding: 1,
		});
		await boss.actions.review.decide({
			verdict: "applies",
			actionId: item?.actionId as string,
			actionType: "bonus",
			exDate: "2024-06-03",
			quantityFactor: 2,
			note: "Company's filing: 1:1 bonus, record date 3 June 2024",
		});
		expect((await holding())?.quantity).toBe("250");
		expect(
			(await anil.actions.forAccount({ accountId: account }))[0]?.sources,
		).toEqual(["nse_feed", "superadmin"]);

		// Kosh's own checks never move a decision a superadmin made.
		await syncCorporateActions();
		expect((await holding())?.quantity).toBe("250");
	});

	it("takes a price move that does not fit as a reason to doubt, not a confirmation", async () => {
		await pricesShowTheBonus();
		announcements = [
			announced(
				"Face Value Split (Sub-Division) - From Rs 10/- Per Share To Re 1/- Per Share",
				"03-Jun-2024",
			),
		];
		expect(await syncCorporateActions()).toMatchObject({ applied: 0 });
		expect((await holding())?.quantity).toBe("150");
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		const [item] = await boss.actions.review.list({ state: "review" });
		expect(item?.stateReason).toContain("NSE's prices do not show ×10");
	});

	it("never guesses a ratio it could not read", async () => {
		announcements = [
			announced("Bonus issue as approved by the Board", "03-Jun-2024"),
		];
		await pricesShowTheBonus();
		await syncCorporateActions();
		expect((await holding())?.quantity).toBe("150");
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		const [item] = await boss.actions.review.list({ state: "review" });
		expect(item).toMatchObject({
			quantityFactor: null,
			stateReason: "Kosh could not read the ratio",
		});
		await boss.actions.review.decide({
			verdict: "applies",
			actionId: item?.actionId as string,
			actionType: "bonus",
			exDate: "2024-06-03",
			quantityFactor: 1.5,
			note: "Exchange circular: 1:2 bonus",
		});
		expect((await holding())?.quantity).toBe("200"); // 100 × 1.5, plus the 50
	});

	it("counts what applies for every account that held the share, and none that bought later", async () => {
		await pricesShowTheBonus();
		await syncCorporateActions();
		const later = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "manual",
				label: "Anil · Later",
			})
		).id;
		await anil.imports.apply(
			file(later, "tb.csv", tradebook([trade("T9", "2024-07-01", 50, 290)])),
		);
		expect(await anil.actions.forAccount({ accountId: later })).toEqual([]);
		expect((await holding(anil, later))?.quantity).toBe("50");

		// Another family's account, uploaded after the fact: already counted, nothing to settle.
		const deepak = await signUp();
		const theirs = (
			await deepak.portfolio.createPerson({ displayName: "Deepak" })
		).id;
		const theirAccount = (
			await deepak.portfolio.createAccount({
				personId: theirs,
				broker: "zerodha",
				label: "Deepak",
			})
		).id;
		await deepak.imports.apply(
			file(
				theirAccount,
				"tb.csv",
				tradebook([trade("T5", "2024-02-01", 10, 510)]),
			),
		);
		expect((await holding(deepak, theirAccount))?.quantity).toBe("20");
		await expect(
			deepak.actions.forAccount({ accountId: account }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("takes a broker's share credit as the second source, and sends one nothing explains to a superadmin", async () => {
		const batch = await db.importBatches
			.where({ accountId: account })
			.select("id")
			.take();
		const credit = (ref: string, date: string, quantity: number) =>
			db.rawShareCredits.create({
				batchId: batch.id,
				accountId: account,
				creditDate: date,
				isin: ALPHAX,
				brokerSymbol: "ALPHAX",
				exchange: "NSE",
				quantity: String(quantity),
				brokerRef: ref,
				rawRow: {},
			});
		await credit("c1", "2024-06-05", 100);
		await credit("c2", "2024-10-10", 50); // ×1.2 on 250 — no announcement says so
		expect(await syncCorporateActions()).toMatchObject({ applied: 1 });
		expect(
			(await anil.actions.forAccount({ accountId: account })).find(
				(a) => a.actionType === "bonus",
			),
		).toMatchObject({
			state: "applies",
			sources: ["nse_feed", "broker_credit"],
		});
		expect((await holding())?.quantity).toBe("250");

		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		const [evidence] = await boss.actions.review.list({ state: "review" });
		expect(evidence).toMatchObject({
			actionType: "share_credit",
			source: "evidence",
			exDate: "2024-10-10",
			quantityFactor: "1.2",
			stateReason: "A broker credited shares no announcement explains",
		});
		// One broker's books are not two witnesses: it is never counted by itself.
		expect((await holding())?.quantity).toBe("250");
	});

	it("on a share only BSE lists, counts a broker's credit that BSE's closes agree with", async () => {
		// No feed carries it: the bonus is first seen as 100 shares credited.
		announcements = [];
		await db.instruments.where({ id: alphax }).update({ priceSource: "bse" });
		await db.priceBars.createMany(
			(
				[
					["2024-05-29", 552],
					["2024-05-30", 556],
					["2024-05-31", 560],
					["2024-06-03", 280],
					["2024-06-04", 284],
				] as const
			).map(([barDate, close]) => ({
				instrumentId: alphax,
				barDate,
				close: String(close),
				source: "bse",
			})),
		);
		clearSeriesCache();
		const batch = await db.importBatches
			.where({ accountId: account })
			.select("id")
			.take();
		await db.rawShareCredits.create({
			batchId: batch.id,
			accountId: account,
			creditDate: "2024-06-07",
			isin: ALPHAX,
			brokerSymbol: "ALPHAX",
			exchange: "BSE",
			quantity: "100",
			brokerRef: "c1",
			rawRow: {},
		});

		await syncCorporateActions(); // the credit becomes a row to check
		await syncCorporateActions(); // BSE's closes speak for it
		const [bonus] = (
			await anil.actions.forAccount({ accountId: account })
		).filter((a) => a.actionType === "bonus");
		expect(bonus).toMatchObject({
			state: "applies",
			exDate: "2024-06-03",
			sources: ["broker_credit", "bse_prices"],
		});
		expect((await holding())?.quantity).toBe("250");

		// Checked again like any other action, it stays counted.
		await syncCorporateActions();
		expect((await holding())?.quantity).toBe("250");
	});

	it("on a share only BSE lists, leaves a credit BSE's closes do not settle to a superadmin", async () => {
		announcements = [];
		await db.instruments.where({ id: alphax }).update({ priceSource: "bse" });
		// The close drifts; nothing moved by a ratio.
		await db.priceBars.createMany(
			(
				[
					["2024-05-31", 560],
					["2024-06-03", 548],
					["2024-06-04", 551],
				] as const
			).map(([barDate, close]) => ({
				instrumentId: alphax,
				barDate,
				close: String(close),
				source: "bse",
			})),
		);
		const batch = await db.importBatches
			.where({ accountId: account })
			.select("id")
			.take();
		await db.rawShareCredits.create({
			batchId: batch.id,
			accountId: account,
			creditDate: "2024-06-07",
			isin: ALPHAX,
			brokerSymbol: "ALPHAX",
			exchange: "BSE",
			quantity: "100",
			brokerRef: "c1",
			rawRow: {},
		});
		await syncCorporateActions();
		await syncCorporateActions();
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		expect(await boss.actions.review.list({ state: "review" })).toEqual([
			expect.objectContaining({
				actionType: "share_credit",
				source: "evidence",
			}),
		]);
		expect((await holding())?.quantity).toBe("150");
	});

	it("takes a holdings statement as the second source, and tells the person when a share is being checked", async () => {
		await syncCorporateActions();
		await anil.imports.apply(
			file(
				account,
				"holdings.csv",
				holdingsFile([`ALPHAX,${ALPHAX},IT,250,300.00`]),
			),
		);
		expect(await syncCorporateActions()).toMatchObject({ applied: 1 });
		expect((await holding())?.quantity).toBe("250");
		expect(await anil.questions.list({ accountId: account })).toEqual([]);

		// An announcement Kosh cannot read: the mismatch is shown, marked as being checked.
		announcements = [
			announced("Bonus issue as approved by the Board", "02-Sep-2024"),
		];
		const other = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Other",
			})
		).id;
		await anil.imports.apply(
			file(other, "tb.csv", tradebook([trade("T7", "2024-07-02", 10, 290)])),
		);
		await anil.imports.apply(
			file(other, "h.csv", holdingsFile([`ALPHAX,${ALPHAX},IT,15,200.00`])),
		);
		await syncCorporateActions();
		const [mismatch] = await anil.questions.list({ accountId: other });
		expect(mismatch).toMatchObject({
			kind: "holding_mismatch",
			expected: "10",
			reported: "15",
			beingChecked: true,
		});
	});

	it("catches what no feed carries from the holdings statement, and a superadmin's entry applies to everyone", async () => {
		announcements = [];
		await syncCorporateActions();
		await anil.imports.apply(
			file(
				account,
				"holdings.csv",
				holdingsFile([
					`ALPHAX,${ALPHAX},IT,250,300.00`,
					"GHOSTX,INETH9Z01019,IT,10,50.00",
					// A rights entitlement: not shares, so no disagreement.
					"ALPHAX-RE-R,INETH1A20019,IT,8,0.00",
				]),
			),
		);
		const mismatches = (
			await anil.questions.list({ accountId: account })
		).filter((q) => q.kind === "holding_mismatch");
		expect(mismatches).toEqual([
			expect.objectContaining({
				symbol: "ALPHAX",
				expected: "150",
				reported: "250",
				beingChecked: false,
				instrumentId: alphax,
			}),
			expect.objectContaining({
				symbol: "GHOSTX",
				expected: "0",
				reported: "10",
				instrumentId: null,
			}),
		]);

		const deepak = await signUp();
		const theirs = (
			await deepak.portfolio.createPerson({ displayName: "Deepak" })
		).id;
		const theirAccount = (
			await deepak.portfolio.createAccount({
				personId: theirs,
				broker: "zerodha",
				label: "Deepak",
			})
		).id;
		await deepak.imports.apply(
			file(
				theirAccount,
				"tb.csv",
				tradebook([trade("T5", "2024-01-02", 10, 500)]),
			),
		);

		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		await boss.actions.review.create({
			instrumentId: alphax,
			actionType: "bonus",
			exDate: "2024-06-03",
			quantityFactor: 2,
			note: "BSE notice: 1:1 bonus, record date 3 June 2024",
		});
		expect((await holding())?.quantity).toBe("250");
		expect((await holding(deepak, theirAccount))?.quantity).toBe("20");
		const left = (await anil.questions.list({ accountId: account })).filter(
			(q) => q.kind === "holding_mismatch",
		);
		expect(left.map((q) => q.kind === "holding_mismatch" && q.symbol)).toEqual([
			"GHOSTX",
		]);
		await anil.questions.dismissHoldingMismatch({
			accountId: account,
			symbol: "GHOSTX",
			asOf: "2024-12-31",
		});
		expect(await anil.questions.list({ accountId: account })).toEqual([]);
	});

	it("points to a sale the ledger charged for that no tradebook has", async () => {
		const missing = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Missing tradebook",
			})
		).id;
		await anil.imports.apply(
			file(missing, "tb.csv", tradebook([trade("T9", "2024-07-01", 100, 500)])),
		);
		await anil.imports.apply(
			file(missing, "ledger.csv", saleWithoutTrade("2024-10-15")),
		);
		await anil.imports.apply(
			file(missing, "h.csv", holdingsFile([`ALPHAX,${ALPHAX},IT,60,500`])),
		);
		const [mismatch] = await anil.questions.list({ accountId: missing });
		expect(mismatch).toMatchObject({
			kind: "holding_mismatch",
			reported: "60",
			untradedSale: { symbol: "ALPHAX", date: "2024-10-15" },
		});
	});

	it("counts shares that went in a buyback as sold, their money paid to the bank", async () => {
		announcements = [announced("Buyback", "15-Oct-2024")];
		await syncCorporateActions();
		const tendered = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Tender",
			})
		).id;
		await anil.imports.apply(
			file(
				tendered,
				"tb.csv",
				tradebook([trade("T8", "2024-01-02", 100, 500)]),
			),
		);
		await anil.imports.apply(
			file(tendered, "h.csv", holdingsFile([`ALPHAX,${ALPHAX},IT,80,500`])),
		);
		const [mismatch] = await anil.questions.list({ accountId: tendered });
		expect(mismatch).toMatchObject({
			kind: "holding_mismatch",
			expected: "100",
			reported: "80",
			offer: { kind: "buyback", date: "2024-10-15" },
		});

		// Only someone who can edit records it, and never more than was held.
		const priya = await signUp();
		await anil.access.grant({
			target: { accountId: tendered },
			email: priya.email,
			level: "view",
		});
		const sale = {
			accountId: tendered,
			instrumentId: alphax,
			kind: "buyback" as const,
			date: "2024-10-20",
			quantity: 20,
			price: 600,
		};
		await expect(priya.questions.tender(sale)).rejects.toMatchObject({
			status: 403,
		});
		await expect(
			anil.questions.tender({ ...sale, quantity: 101 }),
		).rejects.toMatchObject({ status: 400 });

		const before = await anil.money.returns({
			scope: { kind: "account", id: tendered },
		});
		const { batchId } = await anil.questions.tender(sale);
		expect(await anil.questions.list({ accountId: tendered })).toEqual([]);
		expect((await holding(anil, tendered))?.quantity).toBe("80");
		// A sale like any other: on the Sold tab, its ₹12,000 taken out that day.
		const sold = await anil.money.sold({
			scope: { kind: "account", id: tendered },
			period: "all",
		});
		expect(sold.scripts.map((s) => s.symbol)).toEqual(["ALPHAX"]);
		const after = await anil.money.returns({
			scope: { kind: "account", id: tendered },
		});
		expect(Number(after.moved.takenOut) - Number(before.moved.takenOut)).toBe(
			12000,
		);

		// Undone like an upload: the shares are back, and so is the question.
		await anil.imports.undo({ batchId });
		expect((await holding(anil, tendered))?.quantity).toBe("100");
		expect(await anil.questions.list({ accountId: tendered })).toHaveLength(1);
	});

	it("suggests a split or bonus when the statement shows a clean multiple", async () => {
		announcements = [];
		await syncCorporateActions();
		const later = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Old",
			})
		).id;
		await anil.imports.apply(
			file(later, "tb.csv", tradebook([trade("T6", "2024-01-02", 100, 500)])),
		);
		await anil.imports.apply(
			file(later, "h.csv", holdingsFile([`ALPHAX,${ALPHAX},IT,200,250`])),
		);
		const [mismatch] = await anil.questions.list({ accountId: later });
		expect(mismatch).toMatchObject({
			kind: "holding_mismatch",
			expected: "100",
			reported: "200",
			likelyFactor: 2,
		});
	});

	it("moves a merged holding to the company it became, carrying what was paid for it", async () => {
		announcements = [];
		await syncCorporateActions();
		const boss = await signUpSuperadmin("superadmin-actions@kosh.test");
		// BETAX is listed, but nobody has held it yet: the superadmin makes it known.
		const betax = (
			await db.instruments
				.create({
					kind: "equity",
					isin: "INETH2B01011",
					symbolCanonical: "BETAX",
					name: "Beta Industries Ltd",
					currency: "INR",
				})
				.select("id")
		).id;
		await bars(betax, [["2024-12-31", 700]]);
		expect(
			(await boss.actions.review.searchShares({ text: "BETA" }))[0],
		).toMatchObject({ id: betax, symbol: "BETAX" });

		// Two ALPHAX became one BETAX on 2 Sep 2024.
		await boss.actions.review.create({
			instrumentId: alphax,
			actionType: "merger",
			exDate: "2024-09-02",
			quantityFactor: 0.5,
			counterpartInstrumentId: betax,
			note: "NCLT-approved scheme: 1 BETAX for every 2 ALPHAX",
		});
		const { holdings } = await anil.money.holdings({
			scope: { kind: "account", id: account },
			period: "all",
		});
		expect(
			holdings.map((h) => [h.symbol, h.quantity, h.value, h.invested]),
		).toEqual([["BETAX", "75", "52500.00", "64500.00"]]);
		expect(
			(await anil.actions.forAccount({ accountId: account }))[0],
		).toMatchObject({
			actionType: "merger",
			state: "applies",
			quantityBefore: "150",
			quantityAfter: "75",
			counterpart: expect.objectContaining({ symbol: "BETAX" }),
		});
		// ALPHAX sold before the merger with no tradebook for it: the BETAX
		// question names the sale, of the share it was then.
		const merged = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Sold before the merger",
			})
		).id;
		await anil.imports.apply(
			file(merged, "tb.csv", tradebook([trade("T10", "2024-07-01", 100, 500)])),
		);
		await anil.imports.apply(
			file(merged, "ledger.csv", saleWithoutTrade("2024-08-01")),
		);
		await anil.imports.apply(
			file(merged, "h.csv", holdingsFile(["BETAX,INETH2B01011,IT,30,700"])),
		);
		expect(
			(await anil.questions.list({ accountId: merged })).find(
				(q) => q.kind === "holding_mismatch",
			),
		).toMatchObject({
			symbol: "BETAX",
			expected: "50",
			reported: "30",
			untradedSale: { symbol: "ALPHAX", date: "2024-08-01" },
		});

		// A merger needs the other company.
		await expect(
			boss.actions.review.create({
				instrumentId: alphax,
				actionType: "merger",
				exDate: "2024-09-02",
				quantityFactor: 0.5,
				note: "No counterpart given",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});
