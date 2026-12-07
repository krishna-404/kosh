import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { fillSectors } from "@backend/modules/imports/services/sectors.imports.service";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Sectors, from a holdings statement, and what the shares in each did against
// the baseline. A small account, checked by hand:
//
//   1 Jan 2024  ₹1,00,000 in; 2 Jan buys 100 ALPHAS at ₹500, 50 BETAS at ₹200
//   (both IT), 10 DELTS at ₹1,000 (FMCG) and 20 GAMMS at ₹100 (no sector
//   named), settled on the 3rd for ₹72,000.
//   "Today" is Wed 1 Jan 2025; the latest market day is Tue 31 Dec 2024. The
//   last month is measured from the close on Fri 29 Nov 2024:
//     ALPHAS 600 → 660 (+10%), BETAS 200 → 190 (−5%), DELTS 1,000 → 900
//     (−10%), GAMMS 100 → 104 (+4%), NIFTY 50 120 → 126 (+5%).

const ALPHAS = "INETS1A01011";
const BETAS = "INETS2B01012";
const DELTS = "INETS3C01013";
const GAMMS = "INETS4D01014";

const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI s1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,72000.000000,0.000000,28000.000000",
	"Closing Balance,,,,,,28000.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`ALPHAS,${ALPHAS},2024-01-02,NSE,EQ,EQ,buy,false,100,500,S1,T1,2024-01-02T10:00:00`,
	`BETAS,${BETAS},2024-01-02,NSE,EQ,EQ,buy,false,50,200,S2,T2,2024-01-02T10:01:00`,
	`DELTS,${DELTS},2024-01-02,NSE,EQ,EQ,buy,false,10,1000,S3,T3,2024-01-02T10:02:00`,
	`GAMMS,${GAMMS},2024-01-02,NSE,EQ,EQ,buy,false,20,100,S4,T4,2024-01-02T10:03:00`,
].join("\n");
const HOLDINGS = [
	"Client ID,ZZ0000,,,",
	"Equity Holdings Statement as on 2024-12-31,,,,",
	"Symbol,ISIN,Sector,Quantity Available,Average Price",
	`ALPHAS,${ALPHAS},IT,100,500.00`,
	`BETAS,${BETAS},IT,50,200.00`,
	`DELTS,${DELTS},FMCG,10,1000.00`,
	`GAMMS,${GAMMS},,20,100.00`,
].join("\n");

describe("Sectors", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let imports: RouterClient<typeof importsRouter>;
	let accountId: string;

	const file = (fileName: string, text: string) => ({
		accountId,
		fileName,
		contentBase64: Buffer.from(text).toString("base64"),
	});
	const prices = async (instrumentId: string, points: [string, number][]) => {
		await db.priceBars.createMany(
			points.map(([barDate, close]) => ({
				instrumentId,
				barDate,
				close: String(close),
				source: "test",
			})),
		);
		clearSeriesCache();
	};
	const idOf = async (where: { isin: string } | { slug: string }) =>
		(await db.instruments.where(where).select("id").take()).id;
	const sectorOf = async (isin: string) =>
		(await db.instruments.where({ isin }).select("sector").take()).sector;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Sita" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Sita · Zerodha",
			})
		).id;
		await imports.apply(file("ledger.csv", LEDGER));
		await imports.apply(file("tradebook.csv", TRADEBOOK));

		const closes = (nov: number, dec: number): [string, number][] => [
			["2023-12-29", nov],
			["2024-11-29", nov],
			["2024-12-30", dec],
			["2024-12-31", dec],
		];
		await prices(await idOf({ isin: ALPHAS }), closes(600, 660));
		await prices(await idOf({ isin: BETAS }), closes(200, 190));
		await prices(await idOf({ isin: DELTS }), closes(1000, 900));
		await prices(await idOf({ isin: GAMMS }), closes(100, 104));
		await prices(await idOf({ slug: "nifty50" }), [
			["2023-12-29", 100],
			["2024-11-29", 120],
			["2024-12-30", 125],
			["2024-12-31", 126],
		]);
	});
	afterEach(() => unfix());

	it("takes each share's sector from a holdings statement", async () => {
		expect(await sectorOf(ALPHAS)).toBeNull();
		await imports.apply(file("holdings.csv", HOLDINGS));
		expect(await sectorOf(ALPHAS)).toBe("IT");
		expect(await sectorOf(DELTS)).toBe("FMCG");
		expect(await sectorOf(GAMMS)).toBeNull();
	});

	it("adds up the shares in each sector against the baseline, weakest first", async () => {
		await imports.apply(file("holdings.csv", HOLDINGS));
		const sectors = await money.sectors({
			scope: { kind: "account", id: accountId },
			period: "1m",
		});
		expect(sectors).toMatchObject({
			period: "1m",
			from: "2024-11-29",
			to: "2024-12-31",
			baseline: { slug: "nifty50" },
			// 66,000 + 9,500 + 9,000 + 2,080.
			total: "86580.00",
			empty: false,
		});
		expect(sectors.baselineMove).toBeCloseTo(0.05, 10);
		expect(sectors.sectors.map((s) => s.sector)).toEqual(["FMCG", "IT"]);

		const [fmcg, it_] = sectors.sectors;
		expect(fmcg).toMatchObject({
			value: "9000.00",
			change: "-1000.00",
			ahead: 0,
			behind: 1,
		});
		expect(fmcg?.move).toBeCloseTo(-0.1, 10);
		expect(fmcg?.versus).toBeCloseTo(-0.15, 10);

		// Worth ₹70,000 on 29 Nov at today's counts, ₹75,500 now.
		expect(it_).toMatchObject({
			value: "75500.00",
			change: "5500.00",
			ahead: 1,
			behind: 1,
		});
		expect(it_?.move).toBeCloseTo(75500 / 70000 - 1, 10);
		expect(it_?.versus).toBeCloseTo(75500 / 70000 - 1.05, 10);
		expect(it_?.share).toBeCloseTo(75500 / 86580, 10);
		expect(it_?.scripts.map((s) => s.symbol)).toEqual(["BETAS", "ALPHAS"]);

		expect(sectors.unknown).toMatchObject({
			sector: null,
			value: "2080.00",
			behind: 1,
		});
		expect(sectors.unknown?.versus).toBeCloseTo(0.04 - 0.05, 10);
	});

	it("puts every share under no sector before a statement names one", async () => {
		const sectors = await money.sectors({
			scope: { kind: "account", id: accountId },
			period: "1m",
		});
		expect(sectors.sectors).toEqual([]);
		expect(sectors.unknown?.scripts).toHaveLength(4);
		expect(sectors.unknown?.share).toBeCloseTo(1, 10);
	});

	it("fills sectors from statements already in, reading old files again once", async () => {
		await imports.apply(file("holdings.csv", HOLDINGS));
		// As a statement kept before sectors were read: its rows say nothing of them.
		const rows = await db.rawHoldingsSnapshots
			.where({ accountId })
			.select("id", "rawRow");
		for (const row of rows) {
			const { sector: _sector, ...before } = row.rawRow;
			await db.rawHoldingsSnapshots
				.where({ id: row.id })
				.update({ rawRow: before });
		}
		await db.instruments
			.where({ isin: { in: [ALPHAS, BETAS, DELTS] } })
			.update({ sector: null });
		await db.settings.where({ key: "instruments.sectors_from_files" }).delete();

		expect(await fillSectors()).toBe(3);
		expect(await sectorOf(BETAS)).toBe("IT");
		expect(await sectorOf(DELTS)).toBe("FMCG");

		// The files are read once; after that a share takes what the kept rows say.
		await db.instruments.where({ isin: DELTS }).update({ sector: null });
		expect(await fillSectors()).toBe(0);
		expect(await sectorOf(DELTS)).toBeNull();
	});

	it("gives a share added after its statement the statement's sector", async () => {
		await imports.apply(file("holdings.csv", HOLDINGS));
		await db.instruments.where({ isin: ALPHAS }).update({ sector: null });
		await fillSectors();
		expect(await sectorOf(ALPHAS)).toBe("IT");
		// Never over one a share has.
		await db.instruments.where({ isin: BETAS }).update({ sector: "Software" });
		await fillSectors();
		expect(await sectorOf(BETAS)).toBe("Software");
	});

	it("answers only for accounts the caller can see", async () => {
		const stranger = await createUserAndLogin();
		await db.users
			.where({ id: stranger.user.id })
			.update({ emailVerified: true });
		const theirs = createRouterClient(moneyRouter, { context: stranger });
		await expect(
			theirs.sectors({ scope: { kind: "account", id: accountId } }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(await theirs.sectors({})).toMatchObject({
			empty: true,
			sectors: [],
		});

		const access = createRouterClient(accessRouter, {
			context: defaultContext as NonNullable<typeof defaultContext>,
		});
		await access.grant({
			target: { accountId },
			email: stranger.user.email as string,
			level: "view",
		});
		const shared = await theirs.sectors({
			scope: { kind: "account", id: accountId },
		});
		expect(shared.empty).toBe(false);
	});
});
