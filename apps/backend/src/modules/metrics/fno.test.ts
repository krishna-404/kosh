import { db } from "@backend/db/db";
import { importsRouter } from "@backend/modules/imports/imports.router";
import { moneyRouter } from "@backend/modules/metrics/money.router";
import { clearSeriesCache } from "@backend/modules/metrics/services/series.metrics.service";
import { accessRouter } from "@backend/modules/portfolio/access.router";
import { portfolioRouter } from "@backend/modules/portfolio/portfolio.router";
import { defaultContext } from "@backend/test/setup";
import { createUserAndLogin } from "@backend/test/utils/user-auth.utils";
import { xlsx } from "@backend/test/utils/xlsx.utils";
import { createRouterClient } from "@orpc/server";
import { beforeEach, describe, expect, it } from "vitest";

// F&O, kept apart from shares. Both files are spreadsheets in Console's own
// layout (Title Case headers, an empty first column, amounts rounded to four
// places, so a balance can sit 0.0001 from the sum of the lines);
// the holder, contracts and amounts are made up.
//
//   8 Apr 2024   ₹1,00,000 put in
//  16 May        F&O day: −₹2,000
//  17 May        F&O day: +₹500
//  20 May        Zerodha squares off a position: ₹59
//  10 Jun        interest on a debit balance: ₹1.93
//   FY 2024-25 Tax P&L: NIFTY options −₹1,800, BANKNIFTY options +₹500,
//                       brokerage ₹200 and STT ₹59 → −₹1,559, as the ledger.

type Session = Awaited<ReturnType<typeof createUserAndLogin>>;
const as = (context: Session) => ({
	email: context.user.email as string,
	portfolio: createRouterClient(portfolioRouter, { context }),
	access: createRouterClient(accessRouter, { context }),
	imports: createRouterClient(importsRouter, { context }),
	money: createRouterClient(moneyRouter, { context }),
});
type Person = ReturnType<typeof as>;

async function signUp(): Promise<Person> {
	const session = await createUserAndLogin();
	await db.users.where({ id: session.user.id }).update({ emailVerified: true });
	return as(session);
}

const row = (...cells: (string | number)[]) => [null, ...cells];

const LEDGER = xlsx([
	{
		name: "Equity",
		rows: [
			row("Client ID", "ZZ0000"),
			row("Ledger for Equity from 2024-04-01 to 2025-03-31"),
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
			row("Opening Balance", "", "", "", "", "", 0),
			row(
				"Funds added using UPI from ZZ0000 with reference number 1",
				"2024-04-08",
				"NSE-EQ - Z",
				"Bank Receipts",
				0,
				100000,
				100000,
			),
			row(
				"Net obligation for Equity F&O",
				"2024-05-16",
				"NSE-F&O - Z",
				"Book Voucher",
				2000.0001,
				0,
				97999.9998,
			),
			row(
				"Net obligation for Equity F&O",
				"2024-05-17",
				"NSE-F&O - Z",
				"Book Voucher",
				0,
				500,
				98499.9998,
			),
			row(
				"Call and Trade charges(Auto Square Off) for 2024-05-20",
				"2024-05-20",
				"NSE-F&O - Z",
				"Journal Entry",
				59,
				0,
				98440.9998,
			),
			row(
				"Delayed payment charges for May - 2024",
				"2024-06-10",
				"NSE-EQ - Z",
				"Journal Entry",
				1.93,
				0,
				98439.0698,
			),
			row("Closing Balance", "", "", "", "", "", 98439.0698),
		],
	},
]);

const fnoSheet = (contracts: (string | number)[][]) => ({
	name: "F&O",
	rows: [
		row("Client ID", "ZZ0000"),
		row("Taxpnl Statement for F&O from 2024-04-01 to 2025-03-31"),
		row("Charges"),
		row("Account Head", "Amount"),
		row("Brokerage - Z", 200),
		row("Securities Transaction Tax - Z", 59),
		row("Other Charges"),
		row("Other Credits & Debits", 0),
		row("Options"),
		row("Symbol", "Quantity", "Buy Value", "Sell Value", "Realized P&L"),
		...contracts.map((c) => row(...c)),
		row("Futures"),
		row("Symbol", "Quantity", "Buy Value", "Sell Value", "Realized P&L"),
	],
});
const TAX_PNL = xlsx([
	{
		name: "Tradewise Exits from 2024-04-01",
		rows: [
			row("Tradewise Exits from 2024-04-01 to 2025-03-31"),
			row(
				"Symbol",
				"ISIN",
				"Entry Date",
				"Exit Date",
				"Quantity",
				"Buy Value",
				"Sell Value",
				"Profit",
			),
		],
	},
	fnoSheet([
		["NIFTY2452322550PE", 100, 5000, 3200, -1800],
		["BANKNIFTY24JUN51400PE", 15, 1000, 1500, 500],
	]),
	{
		name: "Dividends & Interest",
		rows: [
			row(
				"Symbol",
				"ISIN",
				"Ex-date",
				"Quantity",
				"Dividend Per Share",
				"Net Dividend Amount",
			),
		],
	},
]);

const upload = (accountId: string, fileName: string, bytes: Buffer) => ({
	accountId,
	fileName,
	contentBase64: bytes.toString("base64"),
});

describe("F&O", () => {
	let anil: Person;
	let account: string;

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
		clearSeriesCache();
	});

	it("reads Console's spreadsheet ledger, F&O lines and all, with nothing to ask", async () => {
		const preview = await anil.imports.preview(
			upload(account, "ledger.xlsx", LEDGER),
		);
		expect(preview.problem).toBeNull();
		expect(preview.detected).toEqual({ broker: "zerodha", kind: "ledger" });
		expect(preview.summary).toMatchObject({ new: 5, questions: 0, error: 0 });
	});

	it("keeps F&O out of the shares' figures, and adds it up apart", async () => {
		await anil.imports.apply(upload(account, "ledger.xlsx", LEDGER));
		const scope = { kind: "account" as const, id: account };

		const returns = await anil.money.returns({ scope, period: "all" });
		// Only the deposit was put in. While F&O trades the cash is its margin
		// (ADR-040): its −₹1,559 and the ₹1.93 interest charged meanwhile left
		// the shares' money for F&O — taken out, not a loss of the shares.
		expect(returns.moved).toMatchObject({
			putIn: "100000.00",
			takenOut: "1560.93",
			deposits: 1,
		});
		expect(returns.moved.priceGains).toBe("0.00");
		expect(returns.moved.interest).toBe("0.00");

		const fno = await anil.money.fno({ scope, period: "all" });
		expect(fno).toMatchObject({
			any: true,
			net: "-1559.00",
			netAllTime: "-1559.00",
			first: "2024-05-16",
			last: "2024-05-20",
			years: [
				{
					year: "2024-25",
					net: "-1559.00",
					days: 3,
					reportable: true,
					detail: null,
				},
			],
			yearsWithoutDetail: ["2024-25"],
			accounts: [{ id: account, label: "Anil Zerodha", net: "-1559.00" }],
		});
	});

	it("takes the Tax P&L's F&O year as what made the ledger's net up, and undoes it like any upload", async () => {
		await anil.imports.apply(upload(account, "ledger.xlsx", LEDGER));
		const preview = await anil.imports.preview(
			upload(account, "taxpnl.xlsx", TAX_PNL),
		);
		expect(preview.problem).toBeNull();
		expect(preview.detected).toEqual({ broker: "zerodha", kind: "tax_pnl" });
		expect(preview.span).toEqual({ from: "2024-04-01", to: "2025-03-31" });
		expect(preview.summary).toMatchObject({ new: 4, questions: 0 });

		const applied = await anil.imports.apply(
			upload(account, "taxpnl.xlsx", TAX_PNL),
		);
		const scope = { kind: "account" as const, id: account };
		const fno = await anil.money.fno({ scope, period: "all" });
		expect(fno.years[0]?.detail).toEqual({
			to: "2025-03-31",
			options: "-1300.00",
			futures: "0.00",
			charges: "259.00",
			agrees: true,
		});
		expect(fno.underlyings).toEqual([
			{ name: "BANKNIFTY", amount: "500.00", contracts: 1 },
			{ name: "NIFTY", amount: "-1800.00", contracts: 1 },
		]);
		expect(fno.charges).toEqual([
			{ kind: "brokerage", amount: "200.00" },
			{ kind: "stt", amount: "59.00" },
		]);
		expect(fno.yearsWithoutDetail).toEqual([]);

		// The same year again, downloaded afresh: nothing new.
		const again = xlsx([
			fnoSheet([
				["NIFTY2452322550PE", 100, 5000, 3200, -1800],
				["BANKNIFTY24JUN51400PE", 15, 1000, 1500, 500],
			]),
			{
				name: "Tradewise Exits from 2024-04-01",
				rows: [
					row(
						"Symbol",
						"ISIN",
						"Entry Date",
						"Exit Date",
						"Quantity",
						"Buy Value",
						"Sell Value",
						"Profit",
					),
				],
			},
		]);
		expect(
			(await anil.imports.preview(upload(account, "again.xlsx", again))).problem
				?.code,
		).toBe("nothing_new");

		await anil.imports.undo({ batchId: applied.batchId });
		const after = await anil.money.fno({ scope, period: "all" });
		expect(after.years[0]?.detail).toBeNull();
		expect(after.net).toBe("-1559.00");
	});

	it("follows the period: only the years it touches, and their Tax P&L", async () => {
		await anil.imports.apply(upload(account, "ledger.xlsx", LEDGER));
		await anil.imports.apply(upload(account, "taxpnl.xlsx", TAX_PNL));
		const scope = { kind: "account" as const, id: account };
		const all = await anil.money.fno({ scope, period: "all" });

		// The last year holds no F&O: nothing of 2024-25 is shown, only the all-time net.
		const lastYear = await anil.money.fno({ scope, period: "1y" });
		expect(lastYear).toMatchObject({
			any: true,
			net: "0.00",
			netAllTime: all.netAllTime,
			years: [],
			underlyings: [],
			charges: [],
			reports: null,
			yearsWithoutDetail: [],
		});

		// Days picked inside the year: the ledger's days in them alone, the
		// year's Tax P&L whole (it has no days), and said to be so.
		const picked = await anil.money.fno({
			scope,
			period: "all",
			range: { from: "2024-05-17", to: "2024-06-30" },
		});
		expect(picked.years).toHaveLength(1);
		const [year] = picked.years;
		expect(year).toMatchObject({
			year: "2024-25",
			partFrom: "2024-05-17",
			partTo: "2024-06-30",
		});
		expect(year?.net).toBe(picked.net);
		expect(year?.days).toBeLessThan(all.years[0]?.days ?? 0);
		expect(year?.detail?.agrees).toBe(true);
		expect(picked.reports).toEqual({
			first: "2024-25",
			last: "2024-25",
			whole: false,
		});
		expect(picked.underlyings).toEqual(all.underlyings);

		expect(all.years[0]).toMatchObject({ partFrom: null, partTo: null });
		expect(all.reports).toEqual({
			first: "2024-25",
			last: "2024-25",
			whole: true,
		});
	});

	it("is seen by anyone who can see the account, and by nobody else", async () => {
		await anil.imports.apply(upload(account, "ledger.xlsx", LEDGER));
		const priya = await signUp();
		const scope = { kind: "account" as const, id: account };
		await expect(
			priya.money.fno({ scope, period: "all" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		// Everything she can see holds no F&O.
		expect(
			(await priya.money.fno({ scope: { kind: "everything" }, period: "all" }))
				.any,
		).toBe(false);

		await anil.access.grant({
			target: { accountId: account },
			email: priya.email,
			level: "view",
		});
		expect((await priya.money.fno({ scope, period: "all" })).net).toBe(
			"-1559.00",
		);
		// A viewer cannot add a Tax P&L.
		await expect(
			priya.imports.apply(upload(account, "taxpnl.xlsx", TAX_PNL)),
		).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});
});
