import { OVERVIEW } from "@frontend/copy/overview.copy";
import { describe, expect, it } from "vitest";
import { FIRST_ROWS, shownScripts, spanWords } from "./moves.utils";

describe("Recent moves", () => {
	it("says which days a period covers", () => {
		expect(spanWords({ period: "1m", from: "2024-11-29", to: "2024-12-31" })).toBe(
			"The last month, compared with the close on 29 Nov 2024",
		);
		expect(spanWords({ period: "1d", from: "2024-12-30", to: "2024-12-31" })).toBe(
			"31 Dec 2024, compared with the close on 30 Dec 2024",
		);
	});

	it("shows the weakest few until asked for all", () => {
		const many = Array.from({ length: FIRST_ROWS + 3 }, (_, i) => i);
		expect(shownScripts(many, false)).toEqual(many.slice(0, FIRST_ROWS));
		expect(shownScripts(many, true)).toHaveLength(FIRST_ROWS + 3);
	});

	it("says how many did worse than the baseline in words", () => {
		expect(OVERVIEW.recentMoves.worse(3, 5, "NIFTY 50")).toBe("3 of 5 did worse than NIFTY 50");
		expect(OVERVIEW.recentMoves.worse(5, 5, "NIFTY 50")).toBe("All 5 did worse than NIFTY 50");
		expect(OVERVIEW.recentMoves.worse(1, 1, "NIFTY 50")).toBe("It did worse than NIFTY 50");
		expect(OVERVIEW.recentMoves.worse(0, 4, "gold")).toBe("None did worse than gold");
	});
});
