import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { describe, expect, it } from "vitest";
import {
	countedTotal,
	dividendFacts,
	fieldRefusal,
	financialYearLabel,
	financialYearOf,
	fromPaise,
	gapBetween,
	groupByFinancialYear,
	isDay,
	isRefusal,
	needsFollowUp,
	paiseShown,
	parseAmount,
	perShare,
	readGap,
	rowChoices,
	rupees,
	scriptName,
	shareCount,
	sharesTimesPrice,
	startingAmount,
	todayIso,
	toPaise,
	typedAmount,
} from "./dividends.utils";

const dividend = (over: Partial<Dividend> = {}): Dividend => ({
	id: "d1",
	instrumentId: "i1",
	symbol: "KONKAN",
	name: "Konkan Foods",
	exDate: "2026-11-04",
	quantity: "1284",
	amountPerShare: "5",
	amount: "6420.00",
	capitalAmount: "0.00",
	counted: true,
	state: "open",
	receivedOn: null,
	receivedAmount: null,
	bankReference: null,
	difference: null,
	source: "feed",
	announcement: "Dividend - Rs 5 Per Share",
	...over,
});

describe("amounts", () => {
	it("adds in whole paise", () => {
		expect(toPaise("910.00")).toBe(91000);
		expect(toPaise("2949.5")).toBe(294950);
		expect(toPaise("0.07")).toBe(7);
		expect(fromPaise(294950)).toBe("2949.50");
		expect(fromPaise(0)).toBe("0.00");
	});

	it("writes paise only when there are any", () => {
		expect(rupees("6420.00")).toBe("₹6,420");
		expect(rupees("1488.50")).toBe("₹1,488.50");
		expect(rupees("45654.90")).toBe("₹45,654.90");
		expect(rupees("0.00")).toBe("₹0");
	});

	it("starts a field from the amount as a person would type it", () => {
		expect(paiseShown("910.00")).toBe(0);
		expect(paiseShown("1488.50")).toBe(2);
		expect(typedAmount("910.00")).toBe("910");
		expect(typedAmount("1488.50")).toBe("1488.50");
	});

	it("writes what was announced per share to the paisa, or in full when finer", () => {
		expect(perShare("5")).toBe("₹5.00");
		expect(perShare("6.5")).toBe("₹6.50");
		expect(perShare("17.35")).toBe("₹17.35");
		expect(perShare("2.125")).toBe("₹2.125");
		expect(perShare("1250")).toBe("₹1,250.00");
	});

	it("groups a share count the Indian way and drops empty decimals", () => {
		expect(shareCount("1284")).toBe("1,284");
		expect(shareCount("125000")).toBe("1,25,000");
		expect(shareCount("12.500")).toBe("12.5");
		expect(shareCount("35")).toBe("35");
	});
});

describe("the working: N shares × ₹P", () => {
	it("reads as the board writes it", () => {
		expect(sharesTimesPrice(dividend())).toBe("1,284 shares × ₹5.00");
		expect(sharesTimesPrice(dividend({ quantity: "229", amountPerShare: "7.85" }))).toBe(
			"229 shares × ₹7.85",
		);
	});

	it("says one share, not one shares", () => {
		expect(sharesTimesPrice(dividend({ quantity: "1", amountPerShare: "26" }))).toBe(
			"1 share × ₹26.00",
		);
	});

	it("keeps part-shares", () => {
		expect(sharesTimesPrice(dividend({ quantity: "0.5", amountPerShare: "10" }))).toBe(
			"0.5 shares × ₹10.00",
		);
	});

	it("has nothing to say for one a person entered", () => {
		expect(
			sharesTimesPrice(dividend({ source: "person", quantity: "0", amountPerShare: "0" })),
		).toBeNull();
	});
});

describe("totals", () => {
	it("adds what returns count, whatever reached the bank, and leaves out one added by hand", () => {
		expect(
			countedTotal([
				{ amount: "910.00", counted: true },
				{ amount: "1488.50", counted: true },
				{ amount: "5000.00", counted: false },
			]),
		).toBe("2398.50");
	});

	it("does not drift over many small amounts", () => {
		const many = Array.from({ length: 300 }, () => ({ amount: "0.10", counted: true }));
		expect(countedTotal(many)).toBe("30.00");
	});

	it("is zero for none", () => {
		expect(countedTotal([])).toBe("0.00");
	});
});

describe("what reached the bank, against what was announced", () => {
	it("reads a signed difference as how much, and which way", () => {
		expect(readGap("-642.00")).toEqual({ amount: "642.00", less: true });
		expect(readGap("50.5")).toEqual({ amount: "50.50", less: false });
	});

	it("has no gap when nothing is recorded, or when it matches to the paisa", () => {
		expect(readGap(null)).toBeNull();
		expect(readGap("0.00")).toBeNull();
		expect(readGap("-0.001")).toBeNull();
	});

	it("compares what is being typed with what returns count", () => {
		expect(gapBetween("5778", "6420.00")).toEqual({ amount: "642.00", less: true });
		expect(gapBetween("6420.5", "6420.00")).toEqual({ amount: "0.50", less: false });
		expect(gapBetween("6420", "6420.00")).toBeNull();
	});

	it("follows up one that hasn't come, or came to a different amount", () => {
		expect(needsFollowUp(dividend())).toBe(false);
		expect(
			needsFollowUp(dividend({ state: "received", receivedAmount: "6420.00", difference: "0.00" })),
		).toBe(false);
		expect(
			needsFollowUp(
				dividend({ state: "received", receivedAmount: "5778.00", difference: "-642.00" }),
			),
		).toBe(true);
		expect(needsFollowUp(dividend({ state: "missing" }))).toBe(true);
		// One added by hand is a record only: nothing about it is owed.
		expect(needsFollowUp(dividend({ counted: false, source: "person", state: "missing" }))).toBe(
			false,
		);
	});

	it("starts a receipt from what was recorded, else from what returns count", () => {
		expect(startingAmount(dividend())).toBe("6420");
		expect(startingAmount(dividend({ state: "received", receivedAmount: "5778.00" }))).toBe("5778");
		expect(startingAmount(dividend({ amount: "1488.50" }))).toBe("1488.50");
	});
});

describe("what a row's menu offers", () => {
	it("follows what is recorded", () => {
		expect(rowChoices(dividend())).toEqual(["arrived", "missing"]);
		expect(rowChoices(dividend({ state: "received" }))).toEqual(["missing", "clear"]);
		expect(rowChoices(dividend({ state: "missing" }))).toEqual(["clear"]);
	});

	it("offers nothing more for one added by hand: only its record can change", () => {
		expect(rowChoices(dividend({ counted: false, source: "person", state: "received" }))).toEqual(
			[],
		);
	});
});

describe("financial years (April to March)", () => {
	it("puts a day in the year that starts the April before it", () => {
		expect(financialYearOf("2026-04-01")).toBe(2026);
		expect(financialYearOf("2026-11-04")).toBe(2026);
		expect(financialYearOf("2027-03-31")).toBe(2026);
		expect(financialYearOf("2026-03-31")).toBe(2025);
		expect(financialYearOf("2026-01-01")).toBe(2025);
	});

	it("names a year by both the years it touches", () => {
		expect(financialYearLabel(2026)).toBe("2026–27");
		expect(financialYearLabel(2009)).toBe("2009–10");
		expect(financialYearLabel(1999)).toBe("1999–00");
	});

	it("groups newest year first, newest dividend first, with each year's total and counts", () => {
		const years = groupByFinancialYear([
			dividend({ id: "a", exDate: "2026-11-03", amount: "910.00" }),
			dividend({
				id: "b",
				exDate: "2026-05-15",
				amount: "2949.50",
				state: "received",
				receivedAmount: "2654.55",
				difference: "-294.95",
			}),
			dividend({ id: "c", exDate: "2026-02-04", amount: "1488.50" }),
			dividend({ id: "d", exDate: "2025-05-28", amount: "1797.65", state: "missing" }),
			dividend({
				id: "e",
				exDate: "2024-06-04",
				amount: "1717.50",
				state: "received",
				difference: "0.00",
			}),
			dividend({
				id: "f",
				exDate: "2024-05-01",
				amount: "500.00",
				counted: false,
				source: "person",
			}),
		]);
		expect(years.map((y) => y.label)).toEqual(["2026–27", "2025–26", "2024–25"]);
		expect(years.map((y) => y.startYear)).toEqual([2026, 2025, 2024]);
		expect(years.map((y) => y.dividends.map((d) => d.id))).toEqual([
			["a", "b"],
			["c", "d"],
			["e", "f"],
		]);
		// Every counted one counts in full — hasn't come and less-than-announced alike.
		expect(years.map((y) => y.total)).toEqual(["3859.50", "3286.15", "1717.50"]);
		expect(years.map((y) => y.open)).toEqual([1, 1, 0]);
		expect(years.map((y) => y.followUp)).toEqual([1, 1, 0]);
	});

	it("files a dividend under its ex-date, whenever it reached the bank", () => {
		// Ex-date in March, arrived in April: still the year it went ex.
		const years = groupByFinancialYear([
			dividend({ id: "late", exDate: "2026-03-27", state: "received", receivedOn: "2026-04-09" }),
			dividend({ id: "april", exDate: "2026-04-02" }),
		]);
		expect(years.map((y) => [y.label, y.dividends.map((d) => d.id)])).toEqual([
			["2026–27", ["april"]],
			["2025–26", ["late"]],
		]);
	});

	it("orders within a year by the ex-date, and otherwise as the server sent them", () => {
		const years = groupByFinancialYear([
			dividend({ id: "first", exDate: "2026-06-05" }),
			dividend({ id: "second", exDate: "2026-06-05" }),
			dividend({ id: "older", exDate: "2026-05-20" }),
			dividend({ id: "newest", exDate: "2026-07-01" }),
		]);
		expect(years[0]?.dividends.map((d) => d.id)).toEqual(["newest", "first", "second", "older"]);
	});

	it("has no years for no dividends", () => {
		expect(groupByFinancialYear([])).toEqual([]);
	});
});

describe("how a dividend reads", () => {
	it("has a label for every state", () => {
		expect(D.state).toEqual({
			open: "Not recorded",
			received: "Reached the bank",
			missing: "Hasn’t come",
		});
	});

	it("gives the ex-date and the working under a script's name", () => {
		expect(dividendFacts(dividend())).toEqual(["Ex-date 4 Nov 2026", "1,284 shares × ₹5.00"]);
	});

	it("says how much of a trust's payment is capital paid back", () => {
		expect(
			dividendFacts(
				dividend({ quantity: "200", amountPerShare: "3.55", amount: "710.00", capitalAmount: "112.42" }),
			),
		).toEqual([
			"Ex-date 4 Nov 2026",
			"200 shares × ₹3.55",
			"₹112.42 of it is capital paid back, not income",
		]);
	});

	it("keeps the same line whatever was recorded: returns count the announcement", () => {
		const recorded = dividend({
			state: "received",
			receivedOn: "2026-11-20",
			receivedAmount: "5778.00",
		});
		expect(dividendFacts(recorded)).toEqual(dividendFacts(dividend()));
		expect(dividendFacts(dividend({ state: "missing" }))).toEqual(dividendFacts(dividend()));
	});

	it("says one added by hand is not counted", () => {
		expect(
			dividendFacts(
				dividend({
					source: "person",
					counted: false,
					quantity: "0",
					amountPerShare: "0",
					state: "received",
				}),
			),
		).toEqual(["Not counted in returns"]);
	});
});

describe("what a person types", () => {
	it("takes an amount the way people write one", () => {
		expect(parseAmount("6420")).toBe("6420");
		expect(parseAmount("6,420.50")).toBe("6420.50");
		expect(parseAmount("₹ 6,420.5")).toBe("6420.5");
		expect(parseAmount(" 0 ")).toBe("0");
	});

	it("refuses what is not rupees and paise", () => {
		expect(parseAmount("")).toBeNull();
		expect(parseAmount("abc")).toBeNull();
		expect(parseAmount("-50")).toBeNull();
		expect(parseAmount("12.345")).toBeNull();
		expect(parseAmount("1e5")).toBeNull();
		expect(parseAmount(".5")).toBeNull();
	});

	it("knows a whole calendar date", () => {
		expect(isDay("2026-11-04")).toBe(true);
		expect(isDay("")).toBe(false);
		expect(isDay("2026-11")).toBe(false);
		expect(isDay("2026-13-40")).toBe(false);
	});

	it("gives today as a calendar date where the reader is", () => {
		expect(todayIso(new Date(2026, 10, 4, 23, 30))).toBe("2026-11-04");
		expect(todayIso(new Date(2026, 0, 9))).toBe("2026-01-09");
	});

	it("finds the server's words about one field", () => {
		const refused = {
			data: { fieldErrors: { receivedAmount: ["An amount in rupees, like 6420 or 6420.50"] } },
		};
		expect(fieldRefusal(refused, "receivedAmount")).toBe(
			"An amount in rupees, like 6420 or 6420.50",
		);
		expect(fieldRefusal(refused, "bankReference")).toBeUndefined();
		expect(
			fieldRefusal({ message: "That date hasn’t come yet." }, "receivedAmount"),
		).toBeUndefined();
		expect(fieldRefusal(null, "receivedAmount")).toBeUndefined();
	});

	it("tells a refusal from a failure", () => {
		expect(isRefusal({ status: 400, message: "That date hasn’t come yet." })).toBe(true);
		expect(isRefusal({ status: 500 })).toBe(false);
		expect(isRefusal(new TypeError("Failed to fetch"))).toBe(false);
		expect(isRefusal(null)).toBe(false);
	});
});

describe("scripts", () => {
	it("calls a script by its name, or its symbol when it has none", () => {
		expect(scriptName({ name: "Konkan Foods", symbol: "KONKAN" })).toBe("Konkan Foods");
		expect(scriptName({ name: " ", symbol: "KONKAN" })).toBe("KONKAN");
	});
});
