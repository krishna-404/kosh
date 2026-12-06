import { describe, expect, it } from "vitest";
import { keptOf, largestResult, soldWhen, verdictOf } from "./sold.utils";

describe("which way a sale went", () => {
	it("reads the result's sign, a rupee's rounding as level, and no figure as none", () => {
		expect(verdictOf("1500.00")).toBe("saved");
		expect(verdictOf("-2000.00")).toBe("cost");
		expect(verdictOf("0.40")).toBe("level");
		expect(verdictOf("-0.49")).toBe("level");
		expect(verdictOf(null)).toBeNull();
	});

	it("adds the dividends to what the kept shares are worth", () => {
		expect(keptOf({ worthToday: "10000.00", dividends: "500.00" })).toBe(10500);
		expect(keptOf({ worthToday: null, dividends: "500.00" })).toBeNull();
	});

	it("scales the bars to the largest result either way", () => {
		expect(largestResult([{ result: "1500.00" }, { result: "-2000.00" }, { result: null }])).toBe(2000);
		expect(largestResult([])).toBe(0);
	});
});

describe("when it was sold", () => {
	it("gives the day of a single sale, and the months of several", () => {
		expect(soldWhen({ sales: 1, firstSold: "2024-03-01", lastSold: "2024-03-01" })).toBe("1 Mar 2024");
		expect(soldWhen({ sales: 3, firstSold: "2024-03-01", lastSold: "2024-03-28" })).toBe("3 sales in Mar 2024");
		expect(soldWhen({ sales: 2, firstSold: "2025-03-10", lastSold: "2025-05-20" })).toBe("2 sales, Mar–May 2025");
		expect(soldWhen({ sales: 2, firstSold: "2023-03-01", lastSold: "2024-07-15" })).toBe("2 sales, Mar 2023 – Jul 2024");
	});
});
