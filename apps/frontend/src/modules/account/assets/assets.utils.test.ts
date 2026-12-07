import { describe, expect, it } from "vitest";
import { parseEntryAmount } from "./assets.utils";

describe("parseEntryAmount", () => {
	it("reads rupees as people type them", () => {
		expect(parseEntryAmount("₹1,20,000", "in")).toEqual({ ok: true, value: 120000 });
		expect(parseEntryAmount(" 6420.5 ", "income")).toEqual({ ok: true, value: 6420.5 });
	});
	it("takes 0 only as a value", () => {
		expect(parseEntryAmount("0", "value")).toEqual({ ok: true, value: 0 });
		expect(parseEntryAmount("0", "out")).toEqual({ ok: false, problem: "zero" });
	});
	it("refuses what is not an amount", () => {
		expect(parseEntryAmount("", "in")).toEqual({ ok: false, problem: "empty" });
		expect(parseEntryAmount("12.345", "in")).toEqual({ ok: false, problem: "not_an_amount" });
		expect(parseEntryAmount("-5", "in")).toEqual({ ok: false, problem: "not_an_amount" });
	});
});
