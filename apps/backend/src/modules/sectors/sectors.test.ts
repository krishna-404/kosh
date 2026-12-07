import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import {
	fillSectors,
	recordSectors,
} from "@backend/modules/imports/services/sectors.imports.service";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { signUpSuperadmin } from "@backend/test/utils/corporate_actions.utils";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { createRouterClient, type RouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sectorsRouter } from "./sectors.router";
import { keepSectorIndices } from "./services/indices.sectors.service";

// What each sector is compared with, and a share's sector set by hand.
// A small account, checked by hand:
//
//   2 Jan 2024 buys 100 PHRMA at ₹500 and 50 PHRMB at ₹200 (Pharma) and
//   10 BANKA at ₹1,000 (Banks). "Today" is 1 Jan 2025; the last month runs
//   from the close on 29 Nov 2024 to 31 Dec 2024:
//     PHRMA 600 → 660 (+10%), PHRMB 200 → 190 (−5%), BANKA 1,000 → 900
//     (−10%), the pharma index fund 50 → 52 (+4%), NIFTY 50 120 → 126 (+5%).
//   Pharma is worth ₹75,500 now and was ₹70,000 at today's counts: +7.857%.

const PHRMA = "INETR1A01011";
const PHRMB = "INETR2B01012";
const BANKA = "INETR3C01013";
const FUND_ISIN = "INFTR1A01011";
const FUND_CODE = "990101";
const FUND_NAME = "Test Nifty Pharma Index Fund - Direct Plan - Growth";

const LEDGER = [
	"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
	"Opening Balance,,,,,,0.000000",
	"Funds added using UPI r1,2024-01-01,NSE-EQ - Z,Bank Receipts,0.000000,100000.000000,100000.000000",
	"Net settlement for Equity with settlement number: 1,2024-01-03,NSE-EQ - Z,Book Voucher,70000.000000,0.000000,30000.000000",
	"Closing Balance,,,,,,30000.000000",
].join("\n");
const TRADEBOOK = [
	"symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time",
	`PHRMA,${PHRMA},2024-01-02,NSE,EQ,EQ,buy,false,100,500,R1,Q1,2024-01-02T10:00:00`,
	`PHRMB,${PHRMB},2024-01-02,NSE,EQ,EQ,buy,false,50,200,R2,Q2,2024-01-02T10:01:00`,
	`BANKA,${BANKA},2024-01-02,NSE,EQ,EQ,buy,false,10,1000,R3,Q3,2024-01-02T10:02:00`,
].join("\n");
const HOLDINGS = [
	"Client ID,ZZ0000,,,",
	"Equity Holdings Statement as on 2024-12-31,,,,",
	"Symbol,ISIN,Sector,Quantity Available,Average Price",
	`PHRMA,${PHRMA},Pharma,100,500.00`,
	`PHRMB,${PHRMB},Pharma,50,200.00`,
	`BANKA,${BANKA},Banks,10,1000.00`,
].join("\n");

/** AMFI's list as the test has it: one pharma index fund, nothing for banks. */
const schemesNamed = async (words: readonly string[]) =>
	words.includes("pharma") ? [{ code: FUND_CODE, name: FUND_NAME }] : [];

describe("Sectors' indices and the sectors desk", () => {
	let unfix: () => void;
	let money: RouterClient<typeof moneyRouter>;
	let accountId: string;
	let fundId: string;

	const idOf = async (where: { isin: string } | { slug: string }) =>
		(await db.instruments.where(where).select("id").take()).id;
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
	const closes = (nov: number, dec: number): [string, number][] => [
		["2023-12-29", nov],
		["2024-11-29", nov],
		["2024-12-30", dec],
		["2024-12-31", dec],
	];
	const sectorsNow = () =>
		money.sectors({ scope: { kind: "account", id: accountId }, period: "1m" });

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		unfix = useFixedToday("2025-01-01");
		clearSeriesCache();
		const context = defaultContext;
		const portfolio = createRouterClient(portfolioRouter, { context });
		const imports = createRouterClient(importsRouter, { context });
		money = createRouterClient(moneyRouter, { context });
		const holder = (await portfolio.createPerson({ displayName: "Gita" })).id;
		accountId = (
			await portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Gita · Zerodha",
			})
		).id;
		const file = (fileName: string, text: string) => ({
			accountId,
			fileName,
			contentBase64: Buffer.from(text).toString("base64"),
		});
		await imports.apply(file("ledger.csv", LEDGER));
		await imports.apply(file("tradebook.csv", TRADEBOOK));
		await imports.apply(file("holdings.csv", HOLDINGS));

		fundId = await db.instruments.get("id").create({
			kind: "mf",
			isin: FUND_ISIN,
			symbolCanonical: FUND_CODE,
			name: FUND_NAME,
			currency: "INR",
			amfiCode: FUND_CODE,
			priceSource: "amfi",
		});
		await prices(await idOf({ isin: PHRMA }), closes(600, 660));
		await prices(await idOf({ isin: PHRMB }), closes(200, 190));
		await prices(await idOf({ isin: BANKA }), closes(1000, 900));
		await prices(fundId, closes(50, 52));
		await prices(await idOf({ slug: "nifty50" }), [
			["2023-12-29", 100],
			["2024-11-29", 120],
			["2024-12-30", 125],
			["2024-12-31", 126],
		]);
	});
	afterEach(() => unfix());

	it("gives a sector its index's fund, and sets the sector and its shares against it", async () => {
		expect(await keepSectorIndices(schemesNamed)).toBe(1);
		const fund = await db.instruments
			.find(fundId)
			.select("trackedSince")
			.take();
		// A week before the sector's first buy.
		expect(fund.trackedSince).toBe("2023-12-26");
		// Kept, not made again.
		expect(await keepSectorIndices(schemesNamed)).toBe(0);

		const sectors = await sectorsNow();
		const pharma = sectors.sectors.find((s) => s.sector === "Pharma");
		expect(pharma?.index).toMatchObject({
			instrumentId: fundId,
			name: "NIFTY PHARMA",
			through: FUND_NAME,
		});
		expect(pharma?.move).toBeCloseTo(75500 / 70000 - 1, 10);
		expect(pharma?.index?.move).toBeCloseTo(0.04, 10);
		expect(pharma?.index?.versus).toBeCloseTo(75500 / 70000 - 1.04, 10);
		const phrma = pharma?.scripts.find((s) => s.symbol === "PHRMA");
		expect(phrma?.versusIndex).toBeCloseTo(0.06, 10);

		// No fund for banks: compared with the baseline alone.
		const banks = sectors.sectors.find((s) => s.sector === "Banks");
		expect(banks?.index).toBeNull();
		expect(banks?.scripts[0]?.versusIndex).toBeNull();
		expect(banks?.versus).toBeCloseTo(-0.15, 10);
	});

	it("refuses anyone not on Kosh's team", async () => {
		const someone = await createUserAndLogin();
		await db.users
			.where({ id: someone.user.id })
			.update({ emailVerified: true });
		const desk = createRouterClient(sectorsRouter, { context: someone });
		const refused = { code: "FORBIDDEN" };
		await expect(desk.list()).rejects.toMatchObject(refused);
		await expect(desk.searchShares({ text: "PHRMA" })).rejects.toMatchObject(
			refused,
		);
		await expect(
			desk.setShare({
				instrumentId: await idOf({ isin: PHRMA }),
				sector: "IT",
			}),
		).rejects.toMatchObject(refused);
		await expect(
			desk.setIndex({ sector: "Pharma", pick: null }),
		).rejects.toMatchObject(refused);
	});

	it("puts a share in a sector by hand, over the broker's, until cleared", async () => {
		const boss = await signUpSuperadmin("superadmin-sectors@kosh.test");
		const id = await idOf({ isin: BANKA });

		const found = await boss.sectors.searchShares({ text: "banka" });
		expect(found).toEqual([
			expect.objectContaining({
				instrumentId: id,
				brokerSector: "Banks",
				chosenSector: null,
			}),
		]);
		expect(await boss.sectors.searchShares({ text: BANKA })).toHaveLength(1);

		expect(
			await boss.sectors.setShare({ instrumentId: id, sector: "Pharma" }),
		).toMatchObject({ brokerSector: "Banks", chosenSector: "Pharma" });
		const chosen = await db.instruments
			.find(id)
			.select("sectorChosenByUserId", "sectorChosenAt")
			.take();
		expect(chosen.sectorChosenByUserId).toBe(boss.id);
		expect(chosen.sectorChosenAt).not.toBeNull();

		let sectors = await sectorsNow();
		expect(sectors.sectors.map((s) => s.sector)).toEqual(["Pharma"]);
		expect(sectors.sectors[0]?.scripts).toHaveLength(3);

		// Statements read again never move it.
		await recordSectors([{ isin: BANKA, sector: "Finance" }]);
		await fillSectors();
		sectors = await sectorsNow();
		expect(sectors.sectors.map((s) => s.sector)).toEqual(["Pharma"]);

		// Cleared: the broker's sector (the latest statement's) applies again.
		expect(
			await boss.sectors.setShare({ instrumentId: id, sector: null }),
		).toMatchObject({ brokerSector: "Finance", chosenSector: null });
		sectors = await sectorsNow();
		expect(sectors.sectors.map((s) => s.sector).sort()).toEqual([
			"Finance",
			"Pharma",
		]);

		await expect(
			boss.sectors.setShare({ instrumentId: "nope", sector: "IT" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("changes or clears what a sector is compared with, and the default stays away", async () => {
		const boss = await signUpSuperadmin("superadmin-sectors@kosh.test");
		await keepSectorIndices(schemesNamed);

		let list = await boss.sectors.list();
		expect(list.sectors).toEqual([
			expect.objectContaining({ sector: "Banks", source: "none", shares: 1 }),
			expect.objectContaining({
				sector: "Pharma",
				source: "default",
				index: expect.objectContaining({ name: "NIFTY PHARMA" }),
				shares: 2,
			}),
		]);

		// Banks compared with NIFTY 50, an instrument Kosh prices.
		const nifty = await idOf({ slug: "nifty50" });
		await boss.sectors.setIndex({
			sector: "Banks",
			pick: { kind: "instrument", id: nifty },
		});
		// Pharma with nothing.
		await boss.sectors.setIndex({ sector: "Pharma", pick: null });
		list = await boss.sectors.list();
		expect(list.sectors).toEqual([
			expect.objectContaining({
				sector: "Banks",
				source: "chosen",
				setBy: "superadmin-sectors@kosh.test",
				index: expect.objectContaining({ instrumentId: nifty, through: null }),
			}),
			expect.objectContaining({
				sector: "Pharma",
				source: "cleared",
				index: null,
			}),
		]);

		expect(await keepSectorIndices(schemesNamed)).toBe(0);
		const sectors = await sectorsNow();
		const banks = sectors.sectors.find((s) => s.sector === "Banks");
		expect(banks?.index?.move).toBeCloseTo(0.05, 10);
		expect(banks?.index?.versus).toBeCloseTo(-0.15, 10);
		expect(
			sectors.sectors.find((s) => s.sector === "Pharma")?.index,
		).toBeNull();

		await expect(
			boss.sectors.setIndex({
				sector: "Banks",
				pick: { kind: "instrument", id: "nope" },
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("adds up each period's sectors in money.moves", async () => {
		const moves = await money.moves({
			scope: { kind: "account", id: accountId },
		});
		const month = moves.periods.find((p) => p.period === "1m");
		const pharma = month?.sectors.find((s) => s.sector === "Pharma");
		expect(pharma?.value).toBe("75500.00");
		expect(pharma?.move).toBeCloseTo(75500 / 70000 - 1, 10);
		expect(pharma?.versus).toBeCloseTo(75500 / 70000 - 1.05, 10);
		expect(month?.scripts.find((s) => s.symbol === "BANKA")?.sector).toBe(
			"Banks",
		);
	});
});
