import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { useFixedToday } from "@backend/modules/metrics/services/dates.metrics";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import type { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { xlsx } from "@backend/test/utils/xlsx.utils";
import { createRouterClient } from "@orpc/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// What Kosh still needs, year by year, and what it says when the same year
// comes in twice. Files are spreadsheets in Console's layout — a title row
// stating the dates above each table — with a made-up holder, shares and
// amounts. Today is 7 Dec 2026.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	portfolio: createRouterClient(portfolioRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
});
type Person = ReturnType<typeof as>;

const row = (...cells: (string | number)[]) => [null, ...cells];

const ledger = (
	from: string,
	to: string,
	opening: number,
	lines: (string | number)[][],
	closing: number,
	sheet = "Equity",
) =>
	xlsx([
		{
			name: sheet,
			rows: [
				row("Client ID", "ZZ0000"),
				row(`Ledger for Equity from ${from} to ${to}`),
				[],
				row(
					"Particulars",
					"Posting Date",
					"Cost Center",
					"Voucher Type",
					"Debit",
					"Credit",
					"Net Balance",
				),
				row("Opening Balance", "", "", "", "", "", opening),
				...lines.map((l) => row(...l)),
				row("Closing Balance", "", "", "", "", "", closing),
			],
		},
	]);

const tradebook = (from: string, to: string, trades: (string | number)[][]) =>
	xlsx([
		{
			name: "Equity",
			rows: [
				row("Client ID", "ZZ0000"),
				row(`Tradebook for Equity from ${from} to ${to}`),
				row(
					"Symbol",
					"ISIN",
					"Trade Date",
					"Exchange",
					"Segment",
					"Series",
					"Trade Type",
					"Auction",
					"Quantity",
					"Price",
					"Trade ID",
					"Order ID",
					"Order Execution Time",
				),
				...trades.map((t) => row(...t)),
			],
		},
	]);

const EXIT_HEADER = row(
	"Symbol",
	"ISIN",
	"Entry Date",
	"Exit Date",
	"Quantity",
	"Buy Value",
	"Sell Value",
	"Profit",
);
/** FY 2025-26: 60 BETAX bought in May, sold 15 Sep; ALPHAX bought and sold on 10 Jun. No F&O sheet. */
const TAX_PNL = xlsx([
	{
		name: "Tradewise Exits from 2025-04-01",
		rows: [
			row("Client ID", "ZZ0000"),
			row("Tradewise Exits from 2025-04-01 to 2026-03-31"),
			row("Equity - Intraday"),
			EXIT_HEADER,
			row(
				"ALPHAX",
				"INETQ1A01011",
				"2025-06-10",
				"2025-06-10",
				5,
				500,
				510,
				10,
			),
			row("Equity - Short Term"),
			EXIT_HEADER,
			row(
				"BETAX",
				"INETQ2B01010",
				"2025-05-05",
				"2025-09-15",
				40,
				4000,
				4400,
				400,
			),
			row(
				"BETAX",
				"INETQ2B01010",
				"2025-05-05",
				"2025-09-15",
				20,
				2000,
				2200,
				200,
			),
		],
	},
]);

const upload = (accountId: string, fileName: string, bytes: Buffer) => ({
	accountId,
	fileName,
	contentBase64: bytes.toString("base64"),
});

describe("What Kosh still needs", () => {
	let anil: Person;
	let account: string;
	let timeRuns: () => void;

	beforeEach(async () => {
		if (!defaultContext) throw new Error("defaultContext not initialized");
		await db.users
			.where({ id: defaultContext.user.id })
			.update({ emailVerified: true });
		anil = as(defaultContext);
		const holder = (await anil.portfolio.createPerson({ displayName: "Anil" }))
			.id;
		account = (
			await anil.portfolio.createAccount({
				personId: holder,
				broker: "zerodha",
				label: "Anil Zerodha",
			})
		).id;
		timeRuns = useFixedToday("2026-12-07");
	});
	afterEach(() => timeRuns());

	const FY24 = ledger(
		"2024-04-01",
		"2025-03-31",
		0,
		[
			[
				"Funds added using UPI from ZZ0000 with reference number 1",
				"2024-04-08",
				"NSE-EQ - Z",
				"Bank Receipts",
				0,
				100000,
				100000,
			],
			[
				"Net settlement for Equity with settlement number: 2024100",
				"2024-06-11",
				"NSE-EQ - Z",
				"Book Voucher",
				10000,
				0,
				90000,
			],
		],
		90000,
	);
	// Nothing happened all year: no lines, only the title says it was covered.
	const QUIET_FY25 = ledger("2025-04-01", "2026-03-31", 90000, [], 90000);

	it("reads the dates a file states, and keeps a year with no lines as covered", async () => {
		const first = await anil.imports.preview(
			upload(account, "ledger.xlsx", FY24),
		);
		expect(first.covers).toEqual({ from: "2024-04-01", to: "2025-03-31" });
		expect(first.span).toEqual({ from: "2024-04-08", to: "2024-06-11" });
		await anil.imports.apply(upload(account, "ledger.xlsx", FY24));

		const quiet = await anil.imports.preview(
			upload(account, "ledger (1).xlsx", QUIET_FY25),
		);
		expect(quiet).toMatchObject({
			canApply: true,
			problem: null,
			summary: { new: 0, total: 0 },
			covers: { from: "2025-04-01", to: "2026-03-31" },
		});
		await anil.imports.apply(upload(account, "ledger (1).xlsx", QUIET_FY25));
		const list = await anil.imports.list({ accountId: account });
		expect(list.map((u) => u.covers)).toEqual([
			{ from: "2025-04-01", to: "2026-03-31" },
			{ from: "2024-04-01", to: "2025-03-31" },
		]);

		const { plan, complete } = await anil.imports.history({
			accountId: account,
		});
		expect(
			plan.years.map((y) => [y.year, y.ledger.state, y.tradebook.state]),
		).toEqual([
			// Shares were paid for in June 2024, and no tradebook covers it.
			[2024, "in", "missing"],
			// The year with no lines: nothing was bought or sold, so no tradebook is needed.
			[2025, "in", "not_needed"],
			// Nothing since 31 Mar 2026.
			[2026, "missing", "unknown"],
		]);
		expect(plan.years[0]?.tradebook.months).toEqual(["2024-06"]);
		expect(plan.next).toEqual([
			{
				file: "ledger",
				from: "2026-04-01",
				to: "2026-12-07",
				why: "since",
				optional: false,
			},
			{
				file: "tradebook",
				from: "2024-04-01",
				to: "2025-03-31",
				why: "missing",
				optional: false,
			},
			{
				file: "holdings",
				from: "2026-12-07",
				to: "2026-12-07",
				why: "holdings",
				optional: true,
			},
		]);
		expect(plan.ledgerTo).toBe("2026-03-31");
		expect(complete).toBe(false);
	});

	it("says which dates a file covers when the same year comes in twice", async () => {
		await anil.imports.apply(upload(account, "ledger.xlsx", FY24));

		// The very same file again (Console kept the dates chosen last time).
		const again = await anil.imports.preview(
			upload(account, "ledger (3).xlsx", FY24),
		);
		expect(again).toMatchObject({
			canApply: false,
			problem: { code: "already_uploaded" },
			previous: { fileName: "ledger.xlsx" },
			covers: { from: "2024-04-01", to: "2025-03-31" },
			span: { from: "2024-04-08", to: "2024-06-11" },
		});

		// The same year downloaded again: other bytes, the same lines and dates.
		const sameYear = ledger(
			"2024-04-01",
			"2025-03-31",
			0,
			[
				[
					"Funds added using UPI from ZZ0000 with reference number 1",
					"2024-04-08",
					"NSE-EQ - Z",
					"Bank Receipts",
					0,
					100000,
					100000,
				],
				[
					"Net settlement for Equity with settlement number: 2024100",
					"2024-06-11",
					"NSE-EQ - Z",
					"Book Voucher",
					10000,
					0,
					90000,
				],
			],
			90000,
			"Ledger",
		);
		const twice = await anil.imports.preview(
			upload(account, "ledger (4).xlsx", sameYear),
		);
		expect(twice).toMatchObject({
			canApply: false,
			problem: { code: "nothing_new" },
			covers: { from: "2024-04-01", to: "2025-03-31" },
			span: { from: "2024-04-08", to: "2024-06-11" },
			summary: { new: 0, duplicate: 2 },
		});

		// A quiet year already in: no lines, and its dates are covered already.
		await anil.imports.apply(upload(account, "quiet.xlsx", QUIET_FY25));
		const quietAgain = ledger(
			"2025-04-01",
			"2026-03-31",
			90000,
			[],
			90000,
			"Ledger",
		);
		const repeat = await anil.imports.preview(
			upload(account, "quiet (1).xlsx", quietAgain),
		);
		expect(repeat).toMatchObject({
			canApply: false,
			problem: { code: "nothing_new" },
			covers: { from: "2025-04-01", to: "2026-03-31" },
		});
	});

	it("is up to date when the newest files reach the last few days", async () => {
		const timeRunsEarlier = useFixedToday("2025-04-04");
		await anil.imports.apply(upload(account, "ledger.xlsx", FY24));
		await anil.imports.apply(
			upload(
				account,
				"tradebook.xlsx",
				tradebook("2024-04-01", "2025-03-31", [
					[
						"GAMMAX",
						"INETQ3C01019",
						"2024-06-10",
						"NSE",
						"EQ",
						"EQ",
						"buy",
						"false",
						100,
						100,
						"QT1",
						"QO1",
						"2024-06-10T10:00:00",
					],
				]),
			),
		);
		const { plan, complete } = await anil.imports.history({
			accountId: account,
		});
		timeRunsEarlier();
		expect(
			plan.years.map((y) => [y.year, y.ledger.state, y.tradebook.state]),
		).toEqual([
			[2024, "in", "in"],
			[2025, "in", "in"],
		]);
		expect(plan.next.filter((s) => !s.optional)).toEqual([]);
		expect(complete).toBe(true);
	});

	it("counts the Tax P&L's sales for days no tradebook covers, until a tradebook does", async () => {
		const liveSells = () =>
			db.trades
				.where({ accountId: account, isLive: true, side: "sell" })
				.order({ tradeDate: "ASC" })
				.pluck("quantity");

		// A tradebook for April to June only: the buys, and ALPHAX's day.
		await anil.imports.apply(
			upload(
				account,
				"tradebook.xlsx",
				tradebook("2025-04-01", "2025-06-30", [
					[
						"BETAX",
						"INETQ2B01010",
						"2025-05-05",
						"NSE",
						"EQ",
						"EQ",
						"buy",
						"false",
						60,
						100,
						"QT2",
						"QO2",
						"2025-05-05T10:00:00",
					],
					[
						"ALPHAX",
						"INETQ1A01011",
						"2025-06-10",
						"NSE",
						"EQ",
						"EQ",
						"buy",
						"false",
						5,
						100,
						"QT3",
						"QO3",
						"2025-06-10T10:00:00",
					],
					[
						"ALPHAX",
						"INETQ1A01011",
						"2025-06-10",
						"NSE",
						"EQ",
						"EQ",
						"sell",
						"false",
						5,
						102,
						"QT4",
						"QO4",
						"2025-06-10T11:00:00",
					],
				]),
			),
		);
		expect(await liveSells()).toEqual(["5.00000000"]);

		const preview = await anil.imports.preview(
			upload(account, "taxpnl.xlsx", TAX_PNL),
		);
		expect(preview).toMatchObject({
			canApply: true,
			problem: null,
			detected: { kind: "tax_pnl" },
			covers: { from: "2025-04-01", to: "2026-03-31" },
			// BETAX's sale on 15 Sep is new; the buys and ALPHAX's day are the tradebook's.
			summary: { new: 1, duplicate: 3, error: 0 },
		});
		await anil.imports.apply(upload(account, "taxpnl.xlsx", TAX_PNL));
		expect(await liveSells()).toEqual(["5.00000000", "60.00000000"]);
		let history = await anil.imports.history({ accountId: account });
		expect(
			history.plan.years.find((y) => y.year === 2025)?.tradebook,
		).toMatchObject({
			salesFromTaxPnl: 1,
		});

		// The tradebook for the rest of the year: its two fills take the Tax P&L's place.
		const rest = tradebook("2025-07-01", "2026-03-31", [
			[
				"BETAX",
				"INETQ2B01010",
				"2025-09-15",
				"NSE",
				"EQ",
				"EQ",
				"sell",
				"false",
				40,
				110,
				"QT5",
				"QO5",
				"2025-09-15T10:00:00",
			],
			[
				"BETAX",
				"INETQ2B01010",
				"2025-09-15",
				"NSE",
				"EQ",
				"EQ",
				"sell",
				"false",
				20,
				110,
				"QT6",
				"QO5",
				"2025-09-15T10:00:01",
			],
		]);
		const restPreview = await anil.imports.preview(
			upload(account, "tradebook (1).xlsx", rest),
		);
		// Not taken for trades already in: the Tax P&L's sale only stands in.
		expect(restPreview.summary).toMatchObject({ new: 2, duplicate: 0 });
		await anil.imports.apply(upload(account, "tradebook (1).xlsx", rest));
		expect(await liveSells()).toEqual([
			"5.00000000",
			"40.00000000",
			"20.00000000",
		]);
		history = await anil.imports.history({ accountId: account });
		expect(
			history.plan.years.find((y) => y.year === 2025)?.tradebook,
		).toMatchObject({
			salesFromTaxPnl: 0,
		});

		// The same Tax P&L again adds nothing; undoing the tradebook brings its sale back.
		const uploads = await anil.imports.list({ accountId: account });
		const restUpload = uploads.find((u) => u.fileName === "tradebook (1).xlsx");
		await anil.imports.undo({ batchId: restUpload?.batchId as string });
		expect(await liveSells()).toEqual(["5.00000000", "60.00000000"]);

		// Undoing the Tax P&L takes its sale out with it.
		const taxUpload = uploads.find((u) => u.fileName === "taxpnl.xlsx");
		await anil.imports.undo({ batchId: taxUpload?.batchId as string });
		expect(await liveSells()).toEqual(["5.00000000"]);
	});
});
