import { describe, expect, it } from "vitest";
import { FIRST_ROWS, shownScripts, spanWords } from "./lately.utils";

describe("Lately", () => {
	it("says which days a period covers", () => {
		expect(spanWords({ period: "month", from: "2024-11-30", to: "2024-12-31" })).toBe(
			"This month, since the close on 30 Nov 2024",
		);
		expect(spanWords({ period: "day", from: "2024-12-30", to: "2024-12-31" })).toBe(
			"On 31 Dec 2024, since the close on 30 Dec 2024",
		);
	});

	it("shows the weakest few until asked for all", () => {
		const many = Array.from({ length: FIRST_ROWS + 3 }, (_, i) => i);
		expect(shownScripts(many, false)).toEqual(many.slice(0, FIRST_ROWS));
		expect(shownScripts(many, true)).toHaveLength(FIRST_ROWS + 3);
	});
});
