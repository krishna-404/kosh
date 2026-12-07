import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { describe, expect, it } from "vitest";
import { fromSamePrice, pricePins } from "./price_pins.utils";

const base = { accountId: "a1", accountLabel: "Asha · Zerodha" };
const trade = (date: string, side: "buy" | "sell", quantity: string, price: string, value: string): ShareEvent => ({
	...base,
	kind: "trade",
	date,
	side,
	quantity,
	price,
	value,
	of: null,
	charges: null,
});

// Newest first, as the server sends it.
const HISTORY: ShareEvent[] = [
	trade("2026-09-17", "sell", "4", "1905", "7620"),
	{
		...base,
		kind: "action",
		date: "2026-06-03",
		actionType: "bonus",
		state: "applies",
		announcement: null,
		quantityBefore: "15",
		quantityAfter: "30",
		other: null,
		direction: null,
	},
	trade("2026-05-10", "sell", "2", "1650", "3300"),
	trade("2026-05-10", "buy", "5", "1600", "8000"),
	trade("2026-04-02", "buy", "10", "1480.5", "14805"),
];

describe("what was done, as pins under the price", () => {
	it("marks the first buy, the adds, the sales and a bonus, oldest first, netted by day", () => {
		const pins = pricePins(HISTORY, "2026-04-01", "2026-12-31");
		expect(pins.map(({ date, amount, count, event }) => ({ date, amount, count, event }))).toEqual([
			{ date: "2026-04-02", amount: 14805, count: 1, event: false },
			// Bought ₹8,000 and sold ₹3,300 the same day: ₹4,700 in.
			{ date: "2026-05-10", amount: 4700, count: 2, event: false },
			{ date: "2026-06-03", amount: 0, count: 1, event: true },
			{ date: "2026-09-17", amount: -7620, count: 1, event: false },
		]);
		expect(pins[0]?.lines[0]).toMatch(/^Bought 10 at/);
		expect(pins[1]?.lines[0]).toMatch(/^Added 5 at/);
		expect(pins[1]?.lines[1]).toMatch(/^Sold 2 at/);
	});

	it("keeps only the days the chart shows", () => {
		expect(pricePins(HISTORY, "2026-06-01", "2026-08-31").map((pin) => pin.date)).toEqual(["2026-06-03"]);
	});
});

describe("the baseline from the same price", () => {
	it("starts on the first day both have a close and keeps the baseline's moves", () => {
		const same = fromSamePrice([100, 110, 121], [null, 50, 55]);
		expect(same[0]).toBeNull();
		expect(same[1]).toBeCloseTo(110, 9);
		expect(same[2]).toBeCloseTo(121, 9);
	});
	it("draws nothing when the baseline has no close in the days", () => {
		expect(fromSamePrice([100, 110], [null, null])).toEqual([null, null]);
	});
});
