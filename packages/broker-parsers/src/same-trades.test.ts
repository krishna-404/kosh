import { describe, expect, it } from "vitest";
import { type Fill, sameTradesElsewhere } from "./same-trades";

const fill = (id: string, over: Partial<Fill> = {}): Fill => ({
	id,
	date: "2024-06-03",
	isin: "INE000A01011",
	symbol: "ALPHA",
	side: "buy",
	quantity: "10",
	price: "100",
	...over,
});

describe("the same trades through a second export", () => {
	it("a day's fills already in under other ids are the same trades", () => {
		const existing = [fill("NSE_EQ:order:9", { quantity: "30", price: "101.3333" })];
		const incoming = [fill("Z1", { quantity: "10", price: "101" }), fill("Z2", { quantity: "20", price: "101.5" })];
		expect([...sameTradesElsewhere(incoming, existing)].sort()).toEqual(["Z1", "Z2"]);
	});

	it("a fill already in under an id this file carries is this export's own, not another's", () => {
		const existing = [fill("Z1")];
		// The file carries Z1 too, already in by its id: Z2 is a second, real buy.
		expect(sameTradesElsewhere([fill("Z1"), fill("Z2")], existing)).toEqual(new Set());
		// A file with the day's buy under another id only is another export of it.
		expect(sameTradesElsewhere([fill("Z2")], existing)).toEqual(new Set(["Z2"]));
	});

	it("only what matches one for one is already in; the rest is new", () => {
		const existing = [fill("K1", { quantity: "5", price: "99" })];
		const incoming = [fill("Z1", { quantity: "5", price: "99" }), fill("Z2", { quantity: "7", price: "98" })];
		expect(sameTradesElsewhere(incoming, existing)).toEqual(new Set(["Z1"]));
	});

	it("each fill already in stands for one fill at most", () => {
		const existing = [fill("K1")];
		const incoming = [fill("Z1"), fill("Z2"), fill("Z3")];
		expect(sameTradesElsewhere(incoming, existing).size).toBe(1);
	});

	it("another day, share or side is another trade", () => {
		const existing = [fill("K1")];
		expect(sameTradesElsewhere([fill("Z1", { date: "2024-06-04" })], existing).size).toBe(0);
		expect(sameTradesElsewhere([fill("Z1", { isin: "INE000B01011" })], existing).size).toBe(0);
		expect(sameTradesElsewhere([fill("Z1", { side: "sell" })], existing).size).toBe(0);
	});

	it("money that differs beyond a broker's rounding is not the same", () => {
		const existing = [fill("K1", { quantity: "30", price: "101.3333" })];
		const incoming = [fill("Z1", { quantity: "30", price: "103" })];
		expect(sameTradesElsewhere(incoming, existing).size).toBe(0);
	});

	it("falls back to the symbol when a line has no ISIN", () => {
		const existing = [fill("K1", { isin: null, symbol: "alpha " })];
		expect(sameTradesElsewhere([fill("Z1", { isin: null })], existing).size).toBe(1);
	});
});
