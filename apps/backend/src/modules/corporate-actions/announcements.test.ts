import { db } from "@backend/db/db";
import { corporateActionsRouter } from "@backend/modules/corporate-actions/corporate_actions.router";
import { dividendsRouter } from "@backend/modules/dividends/dividends.router";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useMarketFetcher } from "@backend/modules/market-data/services/fetcher.market";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import {
	type Announcement,
	fakeExchange,
	signUpSuperadmin,
	syncCorporateActions,
} from "@backend/test/utils/corporate_actions.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// What NSE actually announced over three years, beyond splits and bonuses:
// dividends in its untidy wording, a trust's distribution that is partly
// capital coming back, a bonus paid in preference shares, shares cancelled
// under an insolvency plan, and shares a holder brought in themselves.
//
//   2 Jan 2024  Anil buys 100 ALPHAX at ₹500
//   1 Jul 2024  and 50 more at ₹290
//   "today" is 1 Jan 2025; ALPHAX closed at ₹300.

const ALPHAX = "INE001A01011";
const BETAX = "INE002B01012";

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
	});
	let account: string;
	let alphax: string;
	let restoreFetcher: () => void;
	let unfix: () => void;

	const scope = () => ({ scope: { kind: "account" as const, id: account } });
	const holding = async () =>
		(
			await anil().money.holdings({ ...scope(), includeSold: true })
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
		restoreFetcher = useMarketFetcher(fakeExchange(() => announcements));
		announcements = [];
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
		await db.marketState.where({ id: 1 }).increment("pricesVersion");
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
		const boss = await signUpSuperadmin();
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
		const boss = await signUpSuperadmin();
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
});
