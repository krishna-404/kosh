import { describe, expect, it } from "vitest";
import { inkOf, intoWords, leanOf, soldWhen } from "./sold.utils";

describe("which way a figure went", () => {
	it("reads the sign, a rupee's rounding as level, and no figure as none", () => {
		expect(leanOf("1500.00")).toBe("up");
		expect(leanOf("-2000.00")).toBe("down");
		expect(leanOf("0.40")).toBe("level");
		expect(leanOf(-0.49)).toBe("level");
		expect(leanOf(null)).toBeNull();
		expect(leanOf(undefined)).toBeNull();
	});

	it("colours good news, bad news, level and nothing apart", () => {
		expect([inkOf("up"), inkOf("down"), inkOf("level"), inkOf(null)]).toEqual(["pos", "neg", "ink", "ink3"]);
	});

	it("names what the money went into, the most first, and says when it went into nothing", () => {
		const into = (...symbols: string[]) => symbols.map((symbol) => ({ instrumentId: symbol, symbol, amount: "1.00" }));
		expect(intoWords(into("TCS"))).toBe("TCS");
		expect(intoWords(into("TCS", "ITC"))).toBe("TCS, ITC");
		expect(intoWords(into("TCS", "ITC", "SBIN", "WIPRO"))).toBe("TCS, ITC +2");
		expect(intoWords([])).toBeNull();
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
