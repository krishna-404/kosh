import { describe, expect, it } from "vitest";
import { periodInText, statedPeriod } from "./stated-period.js";

// Titles as Console writes them above its tables; the client id is made up.
const row = (...cells: string[]): string[] => ["", ...cells];

describe("statedPeriod", () => {
	it("reads the dates a ledger was downloaded for", () => {
		expect(
			statedPeriod([
				row("Client ID", "ZZ0000"),
				row("Ledger for Equity from 2020-04-01 to 2021-03-31"),
				[],
				row("Particulars", "Posting Date", "Cost Center", "Voucher Type", "Debit", "Credit", "Net Balance"),
			]),
		).toEqual({ from: "2020-04-01", to: "2021-03-31" });
	});

	it("reads a tradebook's and a Tax P&L's title the same way", () => {
		expect(statedPeriod([row("Tradebook for Equity from 2025-04-01 to 2026-03-31")])).toEqual({
			from: "2025-04-01",
			to: "2026-03-31",
		});
		expect(statedPeriod([row("Tradewise Exits from 2025-04-01 to 2026-03-31")])).toEqual({
			from: "2025-04-01",
			to: "2026-03-31",
		});
	});

	it("reads a holdings statement's day as a period of one day", () => {
		expect(statedPeriod([row("Equity Holdings Statement as on 2026-12-07")])).toEqual({
			from: "2026-12-07",
			to: "2026-12-07",
		});
	});

	it("never reads past the preamble into the table's lines", () => {
		expect(
			statedPeriod([
				row("Particulars", "Posting Date", "Net Balance"),
				row("Interest from 2024-04-01 to 2024-04-30", "2024-05-01", "10"),
			]),
		).toBeNull();
	});

	it("says nothing for a CSV with no title, or dates that are not real", () => {
		expect(statedPeriod([["particulars", "posting_date", "net_balance"]])).toBeNull();
		expect(periodInText("from 2021-02-30 to 2021-03-31")).toBeNull();
		expect(periodInText("from 2022-04-01 to 2021-03-31")).toBeNull();
		expect(periodInText("Statement for this year")).toBeNull();
	});
});
