import { describe, expect, it } from "vitest";
import { exitOf, inkOf, leanOf, soldWhen } from "./sold.utils";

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

});

describe("when it was sold", () => {
	it("gives the day of a single sale, and the months of several", () => {
		expect(soldWhen({ sales: 1, firstSold: "2024-03-01", lastSold: "2024-03-01" })).toBe("1 Mar 2024");
		expect(soldWhen({ sales: 3, firstSold: "2024-03-01", lastSold: "2024-03-28" })).toBe("3 sales in Mar 2024");
		expect(soldWhen({ sales: 2, firstSold: "2025-03-10", lastSold: "2025-05-20" })).toBe("2 sales, Mar–May 2025");
		expect(soldWhen({ sales: 2, firstSold: "2023-03-01", lastSold: "2024-07-15" })).toBe("2 sales, Mar 2023 – Jul 2024");
	});
});

describe("which sales made money", () => {
	const held = (gain: string) => ({
		held: {
			boughtFor: "1000.00",
			firstBought: "2024-01-02",
			dividends: "0.00",
			gain,
			change: null,
			sameInBaseline: null,
			baselineChange: null,
			vsBaseline: null,
		},
	});
	it("reads a profit, a loss, and no answer when what was paid is not known", () => {
		expect(exitOf(held("1200.00"))).toBe("profit");
		expect(exitOf(held("0.00"))).toBe("profit");
		expect(exitOf(held("-0.01"))).toBe("loss");
		expect(exitOf({ held: null })).toBeNull();
	});
});
