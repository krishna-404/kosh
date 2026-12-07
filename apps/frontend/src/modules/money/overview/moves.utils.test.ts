import { describe, expect, it } from "vitest";
import { spanWords } from "./moves.utils";

describe("Recent moves", () => {
	it("says which days a period covers", () => {
		expect(spanWords({ period: "1m", from: "2024-11-29", to: "2024-12-31" })).toBe(
			"The last month, compared with the close on 29 Nov 2024",
		);
		expect(spanWords({ period: "1d", from: "2024-12-30", to: "2024-12-31" })).toBe(
			"31 Dec 2024, compared with the close on 30 Dec 2024",
		);
	});

});
