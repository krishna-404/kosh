import { describe, expect, it } from "vitest";
import { defaultFundFor, pickFund, sectorKey } from "./sector_funds.sectors";

describe("A sector's default index", () => {
	it("knows a sector by the broker's words, however written", () => {
		expect(sectorKey("Oil, Gas & Consumable Fuels")).toBe(
			"oil gas and consumable fuels",
		);
		expect(defaultFundFor("IT")?.index).toBe("NIFTY IT");
		expect(defaultFundFor("Pharmaceuticals")?.index).toBe("NIFTY PHARMA");
		expect(defaultFundFor("Oil, Gas & Consumable Fuels")?.index).toBe(
			"NIFTY ENERGY",
		);
		expect(defaultFundFor("Textiles")).toBeNull();
	});

	it("prices an index with a direct growth index fund, else an ETF", () => {
		const it_ = defaultFundFor("IT");
		if (!it_) throw new Error("IT has a default");
		const schemes = [
			{ code: "1", name: "Some Nifty IT Index Fund - Regular Plan - Growth" },
			{ code: "2", name: "Some Nifty IT ETF" },
			{ code: "3", name: "Some Nifty IT Index Fund - Direct Plan - IDCW" },
			{ code: "4", name: "Some Nifty IT Index Fund - Direct Plan - Growth" },
			{
				code: "5",
				name: "Some Nifty IT ETF Fund of Funds - Direct Plan - Growth",
			},
			{ code: "6", name: "Some Nifty 50 Index Fund - Direct Plan - Growth" },
		];
		expect(pickFund(it_, schemes)?.code).toBe("4");
		expect(pickFund(it_, schemes.slice(0, 3))?.code).toBe("2");
		expect(
			pickFund(
				it_,
				schemes.filter((s) => s.code === "1" || s.code === "6"),
			),
		).toBeNull();
	});

	it("keeps the broad bank index apart from the PSU and private ones", () => {
		const bank = defaultFundFor("Banks");
		if (!bank) throw new Error("Banks has a default");
		const schemes = [
			{ code: "1", name: "Some Nifty PSU Bank ETF" },
			{ code: "2", name: "Some Nifty Private Bank ETF" },
			{ code: "3", name: "Some Nifty Bank ETF" },
		];
		expect(pickFund(bank, schemes)?.code).toBe("3");
		expect(defaultFundFor("PSU Banks")?.index).toBe("NIFTY PSU BANK");
	});
});
