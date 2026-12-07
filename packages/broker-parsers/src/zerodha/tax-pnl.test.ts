import { describe, expect, it } from "vitest";
import { detectStatement } from "../detect.js";
import type { Sheet } from "../table.js";
import { fnoUnderlying, parseZerodhaTaxPnl } from "./tax-pnl.js";

// A synthetic Tax P&L in Console's layout: made-up holder, contracts and
// amounts. The column A that Console leaves empty is kept, as it comes.
const row = (...cells: (string | number)[]): string[] => ["", ...cells.map(String)];

const TRADEWISE: Sheet = {
	name: "Tradewise Exits from 2024-04-01",
	rows: [
		row("Client ID", "ZZ0000"),
		row("Tradewise Exits from 2024-04-01 to 2025-03-31"),
		row("Equity - Intraday"),
		row("Symbol", "ISIN", "Entry Date", "Exit Date", "Quantity", "Buy Value", "Sell Value", "Profit"),
	],
};

const FNO: Sheet = {
	name: "F&O",
	rows: [
		row("Client ID", "ZZ0000"),
		row("Client Name", "DEMO HOLDER"),
		row("Taxpnl Statement for F&O from 2024-04-01 to 2025-03-31"),
		row("Realized Profit Breakdown"),
		row("Options Realized Profit", -1500),
		row("Futures Realized Profit", 250),
		row("Turnover Breakdown"),
		row("Options Turnover", 9000),
		row("Charges"),
		row("Account Head", "Amount"),
		row("Brokerage - Z", 120),
		row("Exchange Transaction Charges - Z", 30.5),
		row("Clearing Charges - Z", 0),
		row("Integrated GST - Z", 27.1),
		row("Securities Transaction Tax - Z", 18),
		row("Other Charges"),
		row("Other Credits & Debits", -59),
		row("Options"),
		row("Symbol", "Quantity", "Buy Value", "Sell Value", "Realized P&L"),
		row("NIFTY2461323400PE", 100, 4000, 2000, -2000),
		row("BANKNIFTY24JUN51400PE", 15, 1000, 1500, 500),
		row("Futures"),
		row("Symbol", "Quantity", "Buy Value", "Sell Value", "Realized P&L"),
		row("RELIANCE24JULFUT", 250, 700000, 700250, 250),
	],
};

const DIVIDENDS: Sheet = {
	name: "Dividends & Interest",
	rows: [row("Symbol", "ISIN", "Ex-date", "Quantity", "Dividend Per Share", "Net Dividend Amount")],
};

describe("parseZerodhaTaxPnl", () => {
	it("is recognised as a Tax P&L, not as the dividend statement inside it", () => {
		expect(detectStatement([TRADEWISE, FNO, DIVIDENDS])).toEqual({
			broker: "zerodha",
			kind: "tax_pnl",
			sheet: TRADEWISE.name,
		});
	});

	it("reads each contract, options and futures apart, and the year's charges by kind", () => {
		const parsed = parseZerodhaTaxPnl([TRADEWISE, FNO, DIVIDENDS]);
		expect(parsed.errors).toEqual([]);
		expect(parsed.meta).toEqual({ from: "2024-04-01", to: "2025-03-31" });
		expect(parsed.rows.filter((r) => r.section !== "charge")).toEqual([
			expect.objectContaining({ section: "option", symbol: "NIFTY2461323400PE", underlying: "NIFTY", amount: "-2000" }),
			expect.objectContaining({ section: "option", symbol: "BANKNIFTY24JUN51400PE", underlying: "BANKNIFTY", amount: "500" }),
			expect.objectContaining({ section: "future", symbol: "RELIANCE24JULFUT", underlying: "RELIANCE", amount: "250" }),
		]);
		// Charges cost money (+); nothing is kept for a head that was nil.
		expect(parsed.rows.filter((r) => r.section === "charge").map((r) => [r.symbol, r.amount])).toEqual([
			["brokerage", "120"],
			["exchange_txn", "30.5"],
			["gst", "27.1"],
			["stt", "18"],
			["other", "59"],
		]);
	});

	it("says so when the workbook has no F&O sheet or no year", () => {
		expect(parseZerodhaTaxPnl([TRADEWISE]).errors[0]?.code).toBe("bad_header");
		const noYear = { ...FNO, rows: FNO.rows.filter((r) => !r.join("").includes("Statement for")) };
		expect(parseZerodhaTaxPnl([noYear]).errors.map((e) => e.code)).toContain("bad_date");
	});

	it("reads what a contract is on, in the monthly and weekly names", () => {
		expect(fnoUnderlying("NIFTY22D0818700PE")).toBe("NIFTY");
		expect(fnoUnderlying("NIFTY2452322450CE")).toBe("NIFTY");
		expect(fnoUnderlying("M&M24JUN2900CE")).toBe("M&M");
		expect(fnoUnderlying("BAJAJ-AUTO24AUGFUT")).toBe("BAJAJ-AUTO");
		expect(fnoUnderlying("not a contract")).toBeNull();
	});
});

describe("detectStatement, spreadsheet headers", () => {
	it("reads Console's spreadsheet ledger and tradebook, whose headers have spaces", () => {
		const ledger: Sheet = {
			name: "Equity",
			rows: [row("Particulars", "Posting Date", "Cost Center", "Voucher Type", "Debit", "Credit", "Net Balance")],
		};
		expect(detectStatement([ledger])?.kind).toBe("ledger");
		const tradebook: Sheet = {
			name: "Tradebook",
			rows: [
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
			],
		};
		expect(detectStatement([tradebook])?.kind).toBe("tradebook");
	});
});
