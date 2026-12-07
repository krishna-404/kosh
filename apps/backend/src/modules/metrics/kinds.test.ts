import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { meRouter } from "@backend/modules/users/me.user_app.router";
import { defaultContext } from "@backend/test/setup";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// One account with a share, a gold ETF and cash: ₹1,00,000 in on 1 Jan 2024,
// 100 ALPHAK at ₹500 and 100 GOLDBEES at ₹50 on the 2nd (₹55,000), ₹45,000 left.

const ALPHAK = "INETK1A01011";
const GOLDK = "INETK2G01012";
const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI k1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,55000.000000,0.000000,45000.000000",
	"Closing Balance,,,,,,45000.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAK,${ALPHAK},2024-01-02,NSE,EQ,EQ,buy,false,100,500,K1,L1,2024-01-02T10:00:00`,
	`GOLDBEES,${GOLDK},2024-01-02,NSE,EQ,EQ,buy,false,100,50,K2,L2,2024-01-02T10:01:00`,
].join("\n");

describe("The kinds the header counts", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let me: RouterClient<typeof meRouter>;
	let accountId: string;

	const prices = async (isin: string, points: [string, number][]) => {
		const { id } = await db.instruments.where({ isin }).select("id").take();
		await db.priceBars.createMany(
			points.map(([barDate, close]) => ({
				instrumentId: id,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
		clearSeriesCache();
	};

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		me = createRouterClient(meRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Kiran" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Kiran · Zerodha",
			})
		).id;
		const file = (fileName: string, text: string) => ({
			accountId,
			fileName,
			contentBase64: Buffer.from(text).toString("base64"),
		});
		await imports.apply(file("ledger.csv", LEDGER));
		await imports.apply(file("tradebook.csv", TRADEBOOK));
		await prices(ALPHAK, [
			["2024-01-02", 500],
			["2024-12-31", 600],
		]);
		await prices(GOLDK, [
			["2024-01-02", 50],
			["2024-12-31", 65],
		]);
	});
	afterEach(() => unfix());

	const value = async () =>
		(await money.returns({ scope: { kind: "account", id: accountId } })).value;

	it("counts the whole account, cash and all, by default", async () => {
		expect((await me.view()).view.kinds).toEqual(["equity", "commodity"]);
		expect(await value()).toBe("111500.00");
	});

	it("counts only the shares, or only the gold, when one is chosen", async () => {
		await me.setView({ kinds: ["equity"] });
		expect(await value()).toBe("60000.00");
		const shares = await money.returns({
			scope: { kind: "account", id: accountId },
		});
		// Bought for ₹50,000, worth ₹60,000: the cash is left out.
		expect(shares.moved.putIn).toBe("50000.00");

		await me.setView({ kinds: ["commodity"] });
		expect(await value()).toBe("6500.00");
		const holdings = await money.holdings({
			scope: { kind: "account", id: accountId },
			period: "all",
		});
		expect(holdings.holdings.map((h) => h.symbol)).toEqual(["GOLDBEES"]);
	});
});
