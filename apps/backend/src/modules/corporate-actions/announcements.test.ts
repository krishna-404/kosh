import { db } from "@backend/db/db";
import { corporateActionsRouter } from "@backend/modules/corporate-actions/corporate_actions.router";
import { dividendsRouter } from "@backend/modules/dividends/dividends.router";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useMarketFetcher } from "@backend/modules/market-data/services/fetcher.market";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { questionsRouter } from "@backend/modules/questions/questions.router";
import { defaultContext } from "@backend/test/setup";
import {
	type Announcement,
	type CompanyFiling,
	fakeExchange,
	signUpSuperadmin,
	syncCorporateActions,
} from "@backend/test/utils/corporate_actions.utils";
import { createRouterClient } from "@orpc/server";
import { zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// What NSE actually announced over three years, beyond splits and bonuses:
// dividends in its untidy wording, a trust's distribution that is partly
// capital coming back, a bonus paid in preference shares, shares cancelled
// under an insolvency plan, and shares a holder brought in themselves.
//
//   2 Jan 2024  Anil buys 100 ALPHAX at ₹500
//   1 Jul 2024  and 50 more at ₹290
//   "today" is 1 Jan 2025; ALPHAX closed at ₹300.

const ALPHAX = "INETG1A01011";
const BETAX = "INETG2B01012";

const tradebook = (rows: string[]) =>
	[
		"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
		...rows,
	].join("\n");
const trade = (id: string, date: string, quantity: number, price: number) =>
	`ALPHAX,${ALPHAX},${date},NSE,EQ,EQ,buy,false,${quantity},${price},${id},O${id},${date}T10:00:00`;
const announced = (subject: string, exDate: string): Announcement => ({
	symbol: "ALPHAX",
	isin: ALPHAX,
	subject,
	exDate,
});

let announcements: Announcement[];
let filings: Record<string, CompanyFiling[]>;

describe("What NSE announced", () => {
	const context = () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		return defaultContext;
	};
	const anil = () => ({
		portfolio: createRouterClient(portfolioRouter, { context: context() }),
		imports: createRouterClient(importsRouter, { context: context() }),
		money: createRouterClient(moneyRouter, { context: context() }),
		actions: createRouterClient(corporateActionsRouter, { context: context() }),
		dividends: createRouterClient(dividendsRouter, { context: context() }),
		questions: createRouterClient(questionsRouter, { context: context() }),
	});
	let account: string;
	let alphax: string;
	let restoreFetcher: () => void;
	let unfix: () => void;

	const scope = () => ({ scope: { kind: "account" as const, id: account } });
	const holding = async () =>
		(
			await anil().money.holdings({
				...scope(),
				includeSold: true,
				period: "all",
			})
		).holdings.find((h) => h.symbol === "ALPHAX");
	/** An announcement as an earlier, poorer reading of it left it. */
	const readBefore = (actionType: string, exDate: string, rawText: string) =>
		db.corporateActions.create({
			instrumentId: alphax,
			actionType,
			exDate,
			rawText,
			confidence: "low",
			source: "nse",
			state: "review",
			confirmations: [{ source: "nse_feed" }],
		});

	beforeEach(async () => {
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		restoreFetcher = useMarketFetcher(
			fakeExchange(
				() => announcements,
				() => filings,
			),
		);
		announcements = [];
		filings = {};
		await db.users
			.where({ id: context().user.id })
			.update({ emailVerified: true });
		const holder = (
			await anil().portfolio.createPerson({ displayName: "Anil" })
		).id;
		account = (
			await anil().portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil · Zerodha",
			})
		).id;
		await anil().imports.apply({
			accountId: account,
			fileName: "tb.csv",
			contentBase64: Buffer.from(
				tradebook([
					trade("T1", "2024-01-02", 100, 500),
					trade("T2", "2024-07-01", 50, 290),
				]),
			).toString("base64"),
		});
		alphax = (await db.instruments.where({ isin: ALPHAX }).select("id").take())
			.id;
		await db.instruments
			.where({ id: alphax })
			.update({ priceSource: "nse", trackedSince: "2024-01-02" });
		await db.priceBars.createMany(
			[
				["2024-01-02", 500],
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

	it("reads an announcement again when Kosh reads it better, and drops a reading it no longer makes", async () => {
		const missed = await readBefore(
			"dividend",
			"2024-08-01",
			"Dividend - Rs 7 Per Sh",
		);
		const misread = await readBefore(
			"bonus",
			"2024-09-02",
			"Scheme Of Arrangement - Bonus Ncrps 4:1",
		);
		announcements = [
			announced("Dividend - Rs 7 Per Sh", "01-Aug-2024"),
			announced("Scheme Of Arrangement - Bonus Ncrps 4:1", "02-Sep-2024"),
			announced(
				"Annual General Meetingdividend - Rs 2.5 Per Share",
				"05-Sep-2024",
			),
		];
		await syncCorporateActions();

		// The same row, now with its amount: it counts, on the 150 shares held.
		const reread = await db.corporateActions
			.where({ id: missed.id })
			.select("amountPerShare", "confidence", "state")
			.take();
		expect({
			...reread,
			amountPerShare: Number(reread.amountPerShare),
		}).toEqual({
			amountPerShare: 7,
			confidence: "high",
			state: "applies",
		});
		const { dividends } = await anil().dividends.list({ accountId: account });
		expect(dividends.map((d) => [d.exDate, d.amount]).sort()).toEqual([
			["2024-08-01", "1050.00"],
			["2024-09-05", "375.00"],
		]);

		// A bonus paid in preference shares is not a bonus in shares: the old reading is gone.
		expect(await db.corporateActions.where({ id: misread.id }).exists()).toBe(
			false,
		);
		expect(
			await db.corporateActions
				.where({ instrumentId: alphax, exDate: "2024-09-02" })
				.select("actionType", "state")
				.take(),
		).toEqual({ actionType: "bonus_other", state: "info" });
		expect((await holding())?.quantity).toBe("150");
	});

	it("counts a trust's capital paid back as lowering what was invested, not as income", async () => {
		announcements = [
			announced(
				"Distribution - Rs 5 Per Unit Consisting Of Interest - Rs 3 Per Unit/ Return Of Capital - Rs 2 Per Unit",
				"01-Aug-2024",
			),
		];
		await syncCorporateActions();

		const [paid] = (await anil().dividends.list({ accountId: account }))
			.dividends;
		expect(paid).toMatchObject({ amount: "750.00", capitalAmount: "300.00" });
		// Bought ₹64,500; ₹300 of it came back.
		expect(await holding()).toMatchObject({
			invested: "64200.00",
			gain: String((45000 + 450 - 64200).toFixed(2)),
		});
		const { moved } = await anil().money.returns({ ...scope(), period: "all" });
		expect(moved).toMatchObject({
			dividends: "450.00",
			dividendsToBank: "750.00",
		});
	});

	it("takes shares cancelled under an insolvency plan as lost, from the day they were", async () => {
		const boss = await signUpSuperadmin("superadmin-announcements@kosh.test");
		await boss.actions.review.create({
			instrumentId: alphax,
			actionType: "extinguishment",
			exDate: "2024-11-01",
			quantityFactor: 0,
			note: "NCLT approved the resolution plan; equity extinguished for nothing",
		});
		expect(await holding()).toMatchObject({
			quantity: "0",
			value: "0.00",
			invested: "64500.00",
			gain: "-64500.00",
			sold: true,
		});
		await expect(
			boss.actions.review.create({
				instrumentId: alphax,
				actionType: "extinguishment",
				exDate: "2024-11-02",
				quantityFactor: 2,
				note: "Cancelled shares do not become two",
			}),
		).rejects.toThrow();
	});

	it("leaves shares a holder brought in (an IPO, a gift) with the holder, not the reviewers", async () => {
		const betax = await db.instruments.create({
			kind: "equity",
			isin: BETAX,
			symbolCanonical: "BETAX",
			name: "Beta Industries",
			currency: "INR",
			exchangeCalendar: "NSE",
		});
		const batch = await db.importBatches
			.where({ accountId: account })
			.select("id")
			.take();
		const credit = (ref: string, date: string, quantity: number) =>
			db.rawShareCredits.create({
				batchId: batch.id,
				accountId: account,
				creditDate: date,
				isin: BETAX,
				brokerSymbol: "BETAX",
				exchange: "NSE",
				quantity: String(quantity),
				brokerRef: ref,
				rawRow: {},
			});
		const boss = await signUpSuperadmin("superadmin-announcements@kosh.test");
		const waiting = async () =>
			(await boss.actions.review.list({ state: "review" })).filter(
				(r) => r.share.id === betax.id,
			);

		await credit("ipo", "2024-09-10", 30);
		await syncCorporateActions();
		expect(await waiting()).toEqual([]);

		// After a demerger of something held, new shares are the company's doing: a reviewer looks.
		announcements = [announced("Demerger", "05-Oct-2024")];
		await credit("spun", "2024-10-08", 150);
		await syncCorporateActions();
		expect(await waiting()).toMatchObject([
			{ actionType: "share_credit", exDate: "2024-10-08" },
		]);
	});
	const GAMMAX = "INETG3C01013";
	/** NSE's price file for 15 Nov, ALPHAX's last day: both shares' closes. */
	const closedOn15Nov = async (gammaxClose: string) => {
		const csv = [
			"TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,XpryDt,FininstrmActlXpryDt,StrkPric,OptnTp,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric",
			`d,d,CM,NSE,STK,1,${ALPHAX},ALPHAX,EQ,,,,,ALPHAX LTD,1,1,1,290`,
			`d,d,CM,NSE,STK,2,${GAMMAX},GAMMAX,EQ,,,,,GAMMA HEALTH CARE LTD,1,1,1,${gammaxClose}`,
		].join("\n");
		const content = Buffer.from(zipSync({ "BhavCopy.csv": Buffer.from(csv) }));
		await db.providerPayloads.create({
			source: "nse_bhavcopy",
			key: "2024-11-15",
			url: "test",
			status: "ok",
			sizeBytes: content.length,
			content,
			fetchedAt: Date.now(),
		});
	};
	/** ALPHAX's record date for its scheme, as its notice to NSE reads. */
	const recordDateNotice: CompanyFiling = {
		an_dt: "12-Nov-2024 18:10:01",
		desc: "Record Date",
		attchmntText:
			"Alphax Limited has informed the Exchange that Record date for the purpose of Amalgamation is 18-Nov-2024.",
		sm_isin: ALPHAX,
	};

	/** ALPHAX stopped trading on 15 Nov; the holdings statement of 30 Dec shows none of it, and `gammax` GAMMAX — a company never bought. */
	async function swappedFor(gammax: string): Promise<void> {
		await db.priceBars
			.where({ instrumentId: alphax, barDate: "2024-12-31" })
			.delete();
		await db.priceBars.create({
			instrumentId: alphax,
			barDate: "2024-11-15",
			close: "290",
			source: "nse",
		});
		const scrips = Buffer.from(
			JSON.stringify([
				{
					isin: GAMMAX,
					exchange: "NSE",
					securityId: "9001",
					symbol: "GAMMAX",
					name: "Gamma Health Care Ltd",
					kind: "equity",
				},
			]),
		);
		await db.providerPayloads.create({
			source: "dhan_scrips",
			key: "equity",
			url: "test",
			status: "ok",
			sizeBytes: scrips.length,
			content: scrips,
			fetchedAt: Date.now(),
		});
		const batch = await db.importBatches
			.where({ accountId: account })
			.select("id")
			.take();
		await db.rawHoldingsSnapshots.create({
			batchId: batch.id,
			accountId: account,
			asOf: "2024-12-30",
			isin: GAMMAX,
			brokerSymbol: "GAMMAX",
			quantity: gammax,
			rawRow: {},
		});
		await syncCorporateActions();
		await syncCorporateActions(); // Once only.
	}

	it("sends a share that became another company's, with no announcement, to Kosh's team as a merger", async () => {
		await swappedFor("1725");
		const boss = await signUpSuperadmin("superadmin-announcements@kosh.test");
		const waiting = (
			await boss.actions.review.list({ state: "review" })
		).filter((r) => r.share.id === alphax);
		// Brokers' records alone never count: the terms they imply wait for a superadmin.
		expect(waiting).toMatchObject([
			{
				actionType: "merger",
				exDate: "2024-11-16",
				counterpart: { symbol: "GAMMAX" },
			},
		]);
		expect(Number(waiting[0]?.quantityFactor)).toBe(11.5);
		expect(waiting[0]?.rawText).toContain("(23:2)");

		// ALPHAX's page shows it, not counted yet.
		const before = await anil().money.script({
			...scope(),
			period: "all",
			instrumentId: alphax,
		});
		expect(before.history.find((e) => e.kind === "action")).toMatchObject({
			actionType: "merger",
			state: "review",
			direction: "out",
			other: { symbol: "GAMMAX" },
		});

		// Until it is decided, the holder is told Kosh's team is on it rather than asked.
		const asked = (await anil().questions.list({ accountId: account })).filter(
			(q) => q.kind === "holding_mismatch",
		);
		expect(
			asked
				.map((q) =>
					q.kind === "holding_mismatch" ? [q.symbol, q.beingChecked] : [],
				)
				.sort(),
		).toEqual([
			["ALPHAX", true],
			["GAMMAX", true],
		]);

		// Decided: 150 shares at 23 for 2 are 1,725 whole shares, with what they cost.
		await boss.actions.review.decide({
			verdict: "applies",
			actionId: waiting[0]?.actionId as string,
			actionType: "merger",
			exDate: "2024-11-18",
			quantityFactor: 11.5,
			counterpartInstrumentId: waiting[0]?.counterpart?.id as string,
			note: "Scheme of amalgamation, 23 for 2, record date 18 Nov",
		});
		const gammax = (
			await anil().money.holdings({
				...scope(),
				includeSold: true,
				period: "all",
			})
		).holdings.find((h) => h.symbol === "GAMMAX");
		expect(gammax).toMatchObject({ quantity: "1725", invested: "64500.00" });
		expect(
			(await anil().questions.list({ accountId: account })).filter(
				(q) => q.kind === "holding_mismatch",
			),
		).toEqual([]);

		// GAMMAX's page tells how it came: ALPHAX's buys, whose cost it carries, then the merger.
		const { history } = await anil().money.script({
			...scope(),
			period: "all",
			instrumentId: waiting[0]?.counterpart?.id as string,
		});
		expect(
			history.map((e) => [e.kind, e.kind === "trade" ? e.of?.symbol : null]),
		).toEqual([
			["action", null],
			["trade", "ALPHAX"],
			["trade", "ALPHAX"],
		]);
		expect(history[0]).toMatchObject({
			actionType: "merger",
			direction: "in",
			other: { symbol: "ALPHAX" },
			quantityBefore: "150",
			quantityAfter: "1725",
		});
	});

	it("proposes no ratio for a swap no whole-number ratio explains", async () => {
		await swappedFor("1723");
		const boss = await signUpSuperadmin("superadmin-announcements@kosh.test");
		const waiting = (
			await boss.actions.review.list({ state: "review" })
		).filter((r) => r.share.id === alphax);
		expect(waiting).toMatchObject([
			{ actionType: "merger", counterpart: { symbol: "GAMMAX" } },
		]);
		expect(waiting[0]?.rawText).not.toMatch(/\(\d+:\d+\)/);
	});
	it("counts a merger on its own when NSE's notice of the scheme falls when the old share stopped, and the prices fit", async () => {
		filings = { ALPHAX: [recordDateNotice] };
		// ₹290 for ALPHAX and ₹25.25 for GAMMAX: ×11.49, the 23 for 2 the counts imply.
		await closedOn15Nov("25.25");
		await swappedFor("1725");

		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "stateReason", "confirmations")
			.take();
		expect(action.state).toBe("applies");
		expect(action.confirmations.map((c) => c.source)).toEqual([
			"holdings",
			"nse_announcement",
			"market_ratio",
		]);
		expect(action.confirmations[1]?.detail).toBe(
			"ALPHAX's record date for the scheme: 2024-11-18",
		);
		// Nothing waits for Kosh's team, and the holder holds GAMMAX with what ALPHAX cost.
		const boss = await signUpSuperadmin("superadmin-announcements@kosh.test");
		expect(
			(await boss.actions.review.list({ state: "review" })).filter(
				(r) => r.share.id === alphax,
			),
		).toEqual([]);
		expect(
			(
				await anil().money.holdings({
					...scope(),
					includeSold: true,
					period: "all",
				})
			).holdings.find((h) => h.symbol === "GAMMAX"),
		).toMatchObject({ quantity: "1725", invested: "64500.00" });
		// The announcement filed under another company's ISIN is never read as this one's.
		expect(
			await db.providerPayloads
				.where({ source: "nse_announcements" })
				.pluck("key"),
		).toEqual(expect.arrayContaining(["ALPHAX@2024-11-15"]));
	});

	it("holds a merger for Kosh's team when the two shares' prices do not fit the ratio", async () => {
		filings = { ALPHAX: [recordDateNotice] };
		await closedOn15Nov("100");
		await swappedFor("1725");
		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "stateReason")
			.take();
		expect(action).toEqual({
			state: "review",
			stateReason:
				"The two shares' prices do not fit ×11.5: ALPHAX closed at ₹290 and GAMMAX at ₹100 on 2024-11-15: ×2.9",
		});
	});

	it("holds a merger for Kosh's team when the counts fit more than one ratio, however the prices look", async () => {
		filings = { ALPHAX: [recordDateNotice] };
		// 150 that became 15 is 1 for 10, or 2 for 19: the prices fit either.
		await closedOn15Nov("2900");
		await swappedFor("15");
		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "stateReason", "confirmations")
			.take();
		expect(action.state).toBe("review");
		expect(action.stateReason).toBe(
			"150 → 15 shares fits more than one ratio: NSE confirms the merger; the ratio needs the company's scheme",
		);
		// What was found is kept for the reviewer.
		expect(action.confirmations.map((c) => c.source)).toEqual([
			"holdings",
			"nse_announcement",
			"market_ratio",
		]);
	});

	it("does not take another company's notice filed under the same symbol", async () => {
		filings = {
			ALPHAX: [{ ...recordDateNotice, sm_isin: "INETG9Z01019" }],
		};
		await closedOn15Nov("25.25");
		await swappedFor("1725");
		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "confirmations")
			.take();
		expect(action.state).toBe("review");
		expect(action.confirmations.map((c) => c.source)).toEqual([
			"holdings",
			"market_ratio",
		]);
	});
	it("counts a merger on the new company's notice when it names the old one", async () => {
		// The old company filed nothing NSE lists; the acquirer's record date names it.
		filings = {
			GAMMAX: [
				{
					an_dt: "12-Nov-2024 18:10:01",
					desc: "Record Date",
					attchmntText:
						"Gamma Health Care Limited has informed the Exchange that Record date for the purpose of Scheme of Amalgamation with Alphax Limited is 18-Nov-2024.",
					sm_isin: GAMMAX,
				},
			],
		};
		await swappedFor("1725");
		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "confirmations")
			.take();
		expect(action.state).toBe("applies");
		expect(action.confirmations[1]).toEqual({
			source: "nse_announcement",
			detail: "GAMMAX's record date for the scheme: 2024-11-18",
		});
	});
	it("holds a merger whose old share was worth more than its new shares: something came on top", async () => {
		filings = { ALPHAX: [recordDateNotice] };
		// ₹290 against 11.5 × ₹23 = ₹264.50: 10% more than the shares it became.
		await closedOn15Nov("23");
		await swappedFor("1725");
		const action = await db.corporateActions
			.where({ instrumentId: alphax, actionType: "merger" })
			.select("state", "stateReason")
			.take();
		expect(action.state).toBe("review");
		expect(action.stateReason).toMatch(
			/^ALPHAX traded above what its GAMMAX shares were worth \(×11\.5\): cash or another security may have come on top/,
		);
	});
});
