import type { Plan, PlanYear } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { DOWNLOAD_GUIDE } from "@frontend/copy/download-guide.copy";
import { HISTORY } from "@frontend/copy/history.copy";
import { describe, expect, it } from "vitest";
import {
	datesKeptWords,
	ledgerCell,
	needsFiles,
	showsTaxPnl,
	stepWords,
	taxPnlCell,
	tradebookCell,
	whereToFind,
	yearLabel,
} from "./plan.utils";

const YEAR: PlanYear = {
	year: 2024,
	from: "2024-04-01",
	to: "2025-03-31",
	ledger: { state: "in", missing: [] },
	tradebook: { state: "in", months: [], salesFromTaxPnl: 0 },
	taxPnl: "not_needed",
};

/** The year with only these stretches of its ledger missing. */
const ledgerMissing = (from: string, to: string): PlanYear => ({
	...YEAR,
	ledger: { state: "partly", missing: [{ from, to }] },
});

const PLAN: Plan = { years: [YEAR], next: [], ledgerTo: "2025-03-31", tradebookTo: "2025-03-31" };

describe("what to download next", () => {
	it("needs files only for steps that are not optional", () => {
		expect(needsFiles(PLAN)).toBe(false);
		const holdings = { file: "holdings", from: "2026-12-07", to: "2026-12-07", why: "holdings", optional: true } as const;
		expect(needsFiles({ ...PLAN, next: [holdings] })).toBe(false);
		expect(
			needsFiles({ ...PLAN, next: [{ file: "ledger", from: "2024-04-01", to: "2025-03-31", why: "missing", optional: false }] }),
		).toBe(true);
	});

	it("names a whole financial year, its dates and where Console keeps the file", () => {
		const words = stepWords(
			{ file: "ledger", from: "2021-04-01", to: "2022-03-31", why: "missing", optional: false },
			"zerodha",
		);
		expect(words.title).toBe("Ledger · FY 2021-22");
		expect(words.dates).toBe("1 Apr 2021 to 31 Mar 2022");
		expect(words.where).toBe(whereToFind("zerodha", "ledger"));
		expect(words.where).not.toBeNull();
		expect(words.why).toBe(HISTORY.why.missing);
	});

	it("gives other dates as they are, and says since when nothing is in", () => {
		const words = stepWords(
			{ file: "tradebook", from: "2026-10-17", to: "2026-12-07", why: "since", optional: false },
			"zerodha",
		);
		expect(words.title).toBe("Tradebook · 17 Oct 2026 to 7 Dec 2026");
		expect(words.dates).toBeNull();
		expect(words.why).toBe("Nothing is in after 16 Oct 2026. This brings it up to date.");
	});

	it("uses neutral words for a broker with no guide, and Kosh's own tables for one filled in by hand", () => {
		const step = { file: "tradebook", from: "2024-04-01", to: "2025-03-31", why: "missing", optional: false } as const;
		expect(stepWords(step, null).where).toBeNull();
		expect(stepWords(step, "manual").title).toBe("Trades table · FY 2024-25");
		expect(datesKeptWords(null)).toBe(HISTORY.datesKept);
		expect(datesKeptWords("zerodha")).toBe(DOWNLOAD_GUIDE.zerodha?.datesKept);
	});

	it("calls today's holdings statement today's", () => {
		const words = stepWords(
			{ file: "holdings", from: "2026-12-07", to: "2026-12-07", why: "holdings", optional: true },
			"zerodha",
		);
		expect(words.title).toBe("Holdings · Today’s");
		expect(words.optional).toBe(true);
	});
});

describe("the year-by-year grid", () => {
	it("labels a year as a financial year", () => {
		expect(yearLabel(YEAR)).toBe("FY 2024-25");
	});

	it("says up to when, or from when, a ledger is in, else partly or missing", () => {
		expect(ledgerCell(YEAR)).toEqual({ tone: "in", label: "In", note: null });
		expect(ledgerCell(ledgerMissing("2024-10-17", "2025-03-31")).label).toBe(HISTORY.cell.upTo("16 Oct"));
		expect(ledgerCell(ledgerMissing("2024-04-01", "2024-06-02")).label).toBe(HISTORY.cell.from("3 Jun"));
		expect(ledgerCell(ledgerMissing("2024-07-01", "2024-07-31")).label).toBe(HISTORY.cell.partly);
		expect(ledgerCell({ ...YEAR, ledger: { state: "missing", missing: [] } })).toMatchObject({ tone: "missing" });
	});

	it("names the months a tradebook is missing for, and sales counted from the Tax P&L meanwhile", () => {
		const cell = tradebookCell({
			...YEAR,
			tradebook: { state: "missing", months: ["2024-06", "2024-07"], salesFromTaxPnl: 2 },
		});
		expect(cell.tone).toBe("missing");
		expect(cell.note).toBe("Shares paid for in Jun 2024 and Jul 2024. 2 sales counted from the Tax P&L meanwhile");
		expect(tradebookCell({ ...YEAR, tradebook: { state: "unknown", months: [], salesFromTaxPnl: 0 } })).toEqual({
			tone: "quiet",
			label: HISTORY.cell.unknown,
			note: HISTORY.note.unknown,
		});
		expect(tradebookCell({ ...YEAR, tradebook: { state: "not_needed", months: [], salesFromTaxPnl: 0 } }).label).toBe(
			HISTORY.cell.notNeeded,
		);
	});

	it("shows the Tax P&L column only where a year had F&O or one is in", () => {
		expect(showsTaxPnl(PLAN)).toBe(false);
		const fno = { ...PLAN, years: [{ ...YEAR, taxPnl: "wanted" as const }] };
		expect(showsTaxPnl(fno)).toBe(true);
		expect(taxPnlCell({ ...YEAR, taxPnl: "wanted" }).label).toBe(HISTORY.cell.optional);
		expect(taxPnlCell({ ...YEAR, taxPnl: "in" }).tone).toBe("in");
	});
});
