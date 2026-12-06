import { describe, expect, it } from "vitest";
import { swapTerms, wholeShares } from "./swap.js";

describe("swapTerms", () => {
	it("reads the scheme's ratio back from whole shares, the fraction paid in cash", () => {
		// 31 shares at 23 for 2 are 356.5: 356 credited, the half paid out.
		expect(swapTerms(31, 356)).toEqual({
			factor: 11.5,
			ratio: "23:2",
			exact: true,
		});
		expect(swapTerms(150, 1725)).toEqual({
			factor: 11.5,
			ratio: "23:2",
			exact: true,
		});
		expect(swapTerms(100, 50)).toEqual({ factor: 0.5, ratio: "1:2", exact: true });
		expect(swapTerms(70, 210)).toEqual({ factor: 3, ratio: "3:1", exact: true });
	});

	it("says when a few shares fit more than one ratio, so the counts cannot decide", () => {
		// 1 share that became 11: 11:1? 23:2? 34:3? Any of them.
		expect(swapTerms(1, 11)).toMatchObject({ ratio: "11:1", exact: false });
		expect(swapTerms(2, 23)).toMatchObject({ ratio: "23:2", exact: false });
		expect(swapTerms(10, 115)).toMatchObject({ exact: false });
	});

	it("gives the plain proportion, with no ratio, when no whole-number ratio gives the count", () => {
		const terms = swapTerms(150, 1723);
		expect(terms?.ratio).toBeNull();
		expect(terms?.exact).toBe(false);
		expect(terms?.factor).toBeCloseTo(1723 / 150);
	});

	it("has no terms for nothing", () => {
		expect(swapTerms(0, 10)).toBeNull();
		expect(swapTerms(10, 0)).toBeNull();
	});
});

describe("wholeShares", () => {
	it("floors, without losing a share to rounding", () => {
		expect(wholeShares(31, 11.5)).toBe(356);
		expect(wholeShares(3, 1 / 3)).toBe(1);
	});
});
