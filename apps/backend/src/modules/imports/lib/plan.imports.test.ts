import { describe, expect, it } from "vitest";
import { type PlanFacts, planHistory, planIsComplete } from "./plan.imports";
import {
	financialYearOf,
	mergeStretches,
	subtractStretches,
} from "./stretches.imports";

// What to download next, worked out from what is in. Dates are made up, in
// the shape of a real account: Console files one financial year each.

const fy = (year: number) => ({
	from: `${year}-04-01`,
	to: `${year + 1}-03-31`,
});

const facts = (over: Partial<PlanFacts> = {}): PlanFacts => ({
	today: "2026-12-07",
	ledger: {
		cover: [],
		firstLine: null,
		lastLine: null,
		openingSettled: true,
		gaps: [],
	},
	tradebook: { cover: [], tradeDays: [] },
	settlements: [],
	fnoDays: [],
	taxPnl: [],
	taxPnlSales: [],
	otherDays: [],
	hasHoldings: true,
	...over,
});

describe("stretches", () => {
	it("joins touching stretches and takes covered days out of a year", () => {
		expect(
			mergeStretches([
				{ from: "2021-04-01", to: "2022-03-31" },
				{ from: "2020-04-01", to: "2021-03-31" },
			]),
		).toEqual([{ from: "2020-04-01", to: "2022-03-31" }]);
		expect(
			subtractStretches(fy(2025), [{ from: "2025-06-01", to: "2025-06-30" }]),
		).toEqual([
			{ from: "2025-04-01", to: "2025-05-31" },
			{ from: "2025-07-01", to: "2026-03-31" },
		]);
		expect(financialYearOf("2026-03-31")).toBe(2025);
		expect(financialYearOf("2026-04-01")).toBe(2026);
	});
});

describe("planHistory", () => {
	it("says nothing is in, and asks for nothing yet, when nothing is", () => {
		expect(planHistory(facts())).toEqual({
			years: [],
			next: [],
			ledgerTo: null,
			tradebookTo: null,
		});
	});

	it("names the years a ledger or tradebook is missing, and the stretch since the newest file", () => {
		// The same year downloaded twice instead of FY 2021-22 and FY 2023-24;
		// no tradebook for FY 2025-26; nothing since 16 Oct 2026.
		const plan = planHistory(
			facts({
				ledger: {
					cover: [
						fy(2020),
						fy(2022),
						fy(2024),
						fy(2025),
						{ from: "2026-04-01", to: "2026-10-16" },
					],
					firstLine: "2020-04-03",
					lastLine: "2026-10-16",
					openingSettled: true,
					gaps: [
						{ after: "2021-03-31", before: "2022-04-01" },
						{ after: "2023-03-28", before: "2024-04-02" },
					],
				},
				tradebook: {
					cover: [
						fy(2020),
						fy(2021),
						fy(2022),
						fy(2023),
						fy(2024),
						{ from: "2026-04-01", to: "2026-10-16" },
					],
					tradeDays: ["2020-05-04", "2026-06-01"],
				},
				settlements: [
					"2020-05-05",
					"2025-06-11",
					"2025-09-16",
					"2026-01-20",
					"2026-06-02",
				],
			}),
		);
		expect(
			plan.years.map((y) => [y.year, y.ledger.state, y.tradebook.state]),
		).toEqual([
			[2020, "in", "in"],
			[2021, "missing", "in"],
			[2022, "in", "in"],
			[2023, "missing", "in"],
			[2024, "in", "in"],
			[2025, "in", "missing"],
			[2026, "partly", "unknown"],
		]);
		expect(plan.years[5]?.tradebook.months).toEqual([
			"2025-06",
			"2025-09",
			"2026-01",
		]);
		expect(plan.next).toEqual([
			{ file: "ledger", ...fy(2021), why: "missing", optional: false },
			{ file: "ledger", ...fy(2023), why: "missing", optional: false },
			{
				file: "ledger",
				from: "2026-10-17",
				to: "2026-12-07",
				why: "since",
				optional: false,
			},
			// No tradebook at all that year: the whole year, as Console offers it.
			{ file: "tradebook", ...fy(2025), why: "missing", optional: false },
			{
				file: "tradebook",
				from: "2026-10-17",
				to: "2026-12-07",
				why: "since",
				optional: false,
			},
		]);
		expect(plan.ledgerTo).toBe("2026-10-16");
		expect(planIsComplete(plan, true)).toBe(false);
	});

	it("counts a year with no lines as in when a file says it covers it", () => {
		const plan = planHistory(
			facts({
				today: "2024-03-31",
				ledger: {
					// FY 2022-23 has no lines at all; its file's title says it was covered.
					cover: [fy(2021), fy(2022)],
					firstLine: "2021-04-05",
					lastLine: "2024-03-28",
					openingSettled: true,
					gaps: [],
				},
			}),
		);
		expect(
			plan.years.map((y) => [y.year, y.ledger.state, y.tradebook.state]),
		).toEqual([
			[2021, "in", "not_needed"],
			[2022, "in", "not_needed"],
			[2023, "in", "not_needed"],
		]);
		expect(plan.next).toEqual([]);
		expect(planIsComplete(plan, true)).toBe(true);
	});

	it("asks for the time before a ledger that starts with money already in", () => {
		const plan = planHistory(
			facts({
				ledger: {
					cover: [fy(2025), { from: "2026-04-01", to: "2026-12-05" }],
					firstLine: "2025-04-02",
					lastLine: "2026-12-05",
					openingSettled: false,
					gaps: [],
				},
			}),
		);
		expect(plan.years[0]).toMatchObject({
			year: 2024,
			ledger: { state: "missing" },
		});
		expect(plan.next[0]).toEqual({
			file: "ledger",
			...fy(2024),
			why: "before",
			optional: false,
		});
	});

	it("marks a balance jump inside a year as part of it missing", () => {
		const plan = planHistory(
			facts({
				today: "2026-03-31",
				ledger: {
					cover: [fy(2025)],
					firstLine: "2025-04-02",
					lastLine: "2026-03-30",
					openingSettled: true,
					gaps: [{ after: "2025-06-10", before: "2025-08-01" }],
				},
			}),
		);
		expect(plan.years[0]?.ledger).toEqual({
			state: "partly",
			missing: [{ from: "2025-06-11", to: "2025-07-31" }],
		});
		expect(plan.next[0]).toMatchObject({
			file: "ledger",
			from: "2025-06-11",
			why: "partly",
		});
	});

	it("wants a Tax P&L for a year with F&O, offers a holdings statement, and counts the Tax P&L's sales", () => {
		const plan = planHistory(
			facts({
				today: "2026-03-31",
				ledger: {
					cover: [fy(2025)],
					firstLine: "2025-04-02",
					lastLine: "2026-03-30",
					openingSettled: true,
					gaps: [],
				},
				fnoDays: ["2025-05-16"],
				settlements: ["2025-09-16"],
				taxPnlSales: ["2025-09-15"],
				hasHoldings: false,
			}),
		);
		expect(plan.years[0]).toMatchObject({
			taxPnl: "wanted",
			tradebook: { state: "missing", salesFromTaxPnl: 1 },
		});
		expect(plan.next.filter((s) => s.optional).map((s) => s.file)).toEqual([
			"tax_pnl",
			"holdings",
		]);
		const withReport = planHistory(
			facts({
				today: "2026-03-31",
				ledger: {
					cover: [fy(2025)],
					firstLine: "2025-04-02",
					lastLine: "2026-03-30",
					openingSettled: true,
					gaps: [],
				},
				fnoDays: ["2025-05-16"],
				taxPnl: [fy(2025)],
			}),
		);
		expect(withReport.years[0]?.taxPnl).toBe("in");
	});

	it("doesn't ask for the last few days", () => {
		const plan = planHistory(
			facts({
				ledger: {
					cover: [{ from: "2026-04-01", to: "2026-12-03" }],
					firstLine: "2026-04-01",
					lastLine: "2026-12-03",
					openingSettled: true,
					gaps: [],
				},
			}),
		);
		expect(plan.years[0]?.ledger.state).toBe("in");
		expect(plan.next).toEqual([]);
	});
});
