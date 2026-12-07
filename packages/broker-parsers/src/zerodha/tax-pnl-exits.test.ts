import { describe, expect, it } from "vitest";
import type { Sheet } from "../table.js";
import { parseZerodhaTaxPnlExits } from "./tax-pnl-exits.js";

// A synthetic "Tradewise Exits" sheet in Console's layout: made-up holder,
// shares, ISINs and amounts. Console leaves column A empty.
const row = (...cells: (string | number)[]): string[] => ["", ...cells.map(String)];
const HEADER = row(
	"Symbol",
	"ISIN",
	"Entry Date",
	"Exit Date",
	"Quantity",
	"Buy Value",
	"Sell Value",
	"Profit",
	"Period of Holding",
);

const EXITS: Sheet = {
	name: "Tradewise Exits from 2025-04-01",
	rows: [
		row("Client ID", "ZZ0000"),
		row("PAN", "AAAAA0000A"),
		row("Tradewise Exits from 2025-04-01 to 2026-03-31"),
		row("Equity - Intraday"),
		HEADER,
		row("ALPHAX", "INEXA1A01011", "2025-06-10", "2025-06-10", 10, 1000, 1020, 20, 0),
		row("Equity - Short Term"),
		HEADER,
		row("BETAX", "INEXA2B01010", "2025-05-02", "2025-09-15", 5, 1000, 1100, 100, 136),
		row("BETAX", "INEXA2B01010", "2025-05-03", "2025-09-15", 3, 600, 660, 60, 135),
		row("", "", "", "", "", "", "", 160, ""),
		row("Equity - Long Term"),
		HEADER,
		row("GAMMAX", "INEXA3C01019", "2021-01-04", "2025-11-20", 20, 2000, 5000, 3000, 1781),
		row("Equity - Buyback"),
		HEADER,
		row("DELTAX", "INEXA4D01017", "2022-01-04", "2025-12-01", 4, 400, 800, 400, 1427),
		row("Mutual Funds"),
		HEADER,
		row("SOMEFUND", "INFXA5E01015", "2024-01-04", "2025-12-01", 40, 400, 800, 400, 697),
	],
};

describe("parseZerodhaTaxPnlExits", () => {
	it("reads every sale of shares in the year, with the buy it closed", () => {
		const parsed = parseZerodhaTaxPnlExits([EXITS]);
		expect(parsed.errors).toEqual([]);
		expect(parsed.meta).toEqual({ from: "2025-04-01", to: "2026-03-31", found: true });
		expect(parsed.rows.map((r) => [r.section, r.symbol, r.entryDate, r.exitDate, r.quantity, r.sellValue])).toEqual([
			["intraday", "ALPHAX", "2025-06-10", "2025-06-10", "10", "1020"],
			["short_term", "BETAX", "2025-05-02", "2025-09-15", "5", "1100"],
			["short_term", "BETAX", "2025-05-03", "2025-09-15", "3", "660"],
			["long_term", "GAMMAX", "2021-01-04", "2025-11-20", "20", "5000"],
		]);
	});

	it("leaves buybacks and funds alone: those are not sales on the exchange", () => {
		const symbols = parseZerodhaTaxPnlExits([EXITS]).rows.map((r) => r.symbol);
		expect(symbols).not.toContain("DELTAX");
		expect(symbols).not.toContain("SOMEFUND");
	});

	it("says when the workbook has no list of sales, and flags a line it can't read", () => {
		expect(parseZerodhaTaxPnlExits([{ name: "F&O", rows: [] }]).meta.found).toBe(false);
		const bad = parseZerodhaTaxPnlExits([
			{
				name: "Tradewise Exits from 2025-04-01",
				rows: [row("Equity - Short Term"), HEADER, row("BETAX", "INEXA2B01010", "2025-05-02", "2025-09-15", "five", 1, 1, 0, 1)],
			},
		]);
		expect(bad.errors).toEqual([expect.objectContaining({ row: 3, code: "bad_number" })]);
	});

	it("takes dates written day first", () => {
		const parsed = parseZerodhaTaxPnlExits([
			{
				name: "Tradewise Exits",
				rows: [row("Equity - Long Term"), HEADER, row("GAMMAX", "INEXA3C01019", "04-01-2021", "20/11/2025", 20, 2000, 5000, 3000, 1781)],
			},
		]);
		expect(parsed.rows[0]).toMatchObject({ entryDate: "2021-01-04", exitDate: "2025-11-20" });
	});
});
