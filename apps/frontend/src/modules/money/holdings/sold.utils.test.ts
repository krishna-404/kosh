import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { describe, expect, it } from "vitest";
import { exitOf, inkOf, keptLean, leanOf, soldWhen, sortSold } from "./sold.utils";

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

	it("reads behind the portfolio, kept, as the good news", () => {
		expect(keptLean(-0.052)).toBe("up");
		expect(keptLean(0.135)).toBe("down");
		expect(keptLean(0)).toBe("level");
		expect(keptLean(null)).toBeNull();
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

describe("the list's order", () => {
	const script = (name: string, lastSold: string, gain: string | null, vsBaseline: string | null, gap: number | null): SoldScript => ({
		instrumentId: name,
		symbol: name,
		name,
		stillHeld: false,
		soldFrom: [],
		sales: 1,
		firstSold: lastSold,
		lastSold,
		quantity: "10",
		soldFor: "1000.00",
		held:
			gain === null
				? null
				: {
						boughtFor: "1000.00",
						firstBought: "2024-01-02",
						dividends: "0.00",
						gain,
						change: null,
						sameInBaseline: null,
						baselineChange: null,
						vsBaseline,
					},
		ifKept: {
			kept: null,
			keptChange: null,
			inPortfolio: null,
			portfolioChange: null,
			inBaseline: null,
			baselineChange: null,
			vsPortfolio: null,
			vsBaseline: null,
			gap,
		},
	});
	const scripts = [
		script("ALPHA", "2025-03-01", "500.00", "120.00", 0.135),
		script("BETA", "2025-06-01", "-300.00", null, -0.339),
		script("GAMMA", "2024-11-01", null, null, null),
	];
	const names = (rows: SoldScript[]) => rows.map((row) => row.name);

	it("sorts by each column, largest first, a script with no figure last", () => {
		expect(names(sortSold(scripts, [{ key: "sold", dir: "desc" }]))).toEqual(["BETA", "ALPHA", "GAMMA"]);
		expect(names(sortSold(scripts, [{ key: "sold", dir: "asc" }]))).toEqual(["GAMMA", "ALPHA", "BETA"]);
		expect(names(sortSold(scripts, [{ key: "result", dir: "asc" }]))).toEqual(["BETA", "ALPHA", "GAMMA"]);
		expect(names(sortSold(scripts, [{ key: "held", dir: "desc" }]))).toEqual(["ALPHA", "BETA", "GAMMA"]);
		// Kept: the biggest gap over the portfolio (better kept) first; turned round, selling's best first.
		expect(names(sortSold(scripts, [{ key: "kept", dir: "desc" }]))).toEqual(["ALPHA", "BETA", "GAMMA"]);
		expect(names(sortSold(scripts, [{ key: "kept", dir: "asc" }]))).toEqual(["BETA", "ALPHA", "GAMMA"]);
	});

	it("breaks one column's ties with the next", () => {
		const tied = [
			script("ALPHA", "2025-03-01", "500.00", null, 0.135),
			script("BETA", "2025-06-01", "-300.00", null, -0.339),
			script("DELTA", "2025-01-01", "200.00", null, 0.4),
			script("GAMMA", "2024-11-01", null, null, null),
		];
		// No figure while held for any of them: the kept gap decides, the newest sale after it.
		expect(
			names(
				sortSold(tied, [
					{ key: "held", dir: "desc" },
					{ key: "kept", dir: "asc" },
				]),
			),
		).toEqual(["BETA", "ALPHA", "DELTA", "GAMMA"]);
		// A column that decides everything leaves nothing to the next.
		expect(
			names(
				sortSold(tied, [
					{ key: "result", dir: "desc" },
					{ key: "kept", dir: "asc" },
				]),
			),
		).toEqual(["ALPHA", "DELTA", "BETA", "GAMMA"]);
	});
});
