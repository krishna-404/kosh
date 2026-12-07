import type { AccountAction } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { kindWord } from "@frontend/copy/corporate_actions.copy";
import { describe, expect, it } from "vitest";
import { actionChange, actionHeading, sourcesWords } from "./corporate_actions.utils";

const share = { id: "i1", symbol: "ALPHAX", name: "Alpha Industries", isin: "INE000A01011" };
const other = { id: "i2", symbol: "BETAX", name: "Beta Holdings", isin: "INE000B01019" };

const BONUS: AccountAction = {
	actionId: "ca1",
	share,
	actionType: "bonus",
	announcement: "Bonus 1:1",
	exDate: "2024-06-03",
	state: "applies",
	quantityBefore: "100",
	quantityAfter: "200",
	counterpart: null,
	sources: ["nse_feed", "nse_prices"],
};

describe("a split, bonus or merger on an account", () => {
	it("says the kind, the day it took effect and what it did to the holding", () => {
		expect(actionHeading(BONUS)).toBe("Bonus · from 3 Jun 2024");
		expect(actionChange(BONUS)).toEqual({ before: "100 shares", after: "200 shares" });
		expect(
			actionChange({ ...BONUS, actionType: "split", quantityBefore: "1200", quantityAfter: "12000" }),
		).toEqual({ before: "1,200 shares", after: "12,000 shares" });
	});

	it("names both companies for a merger or a demerger", () => {
		const merger = {
			...BONUS,
			actionType: "merger",
			quantityBefore: "150",
			quantityAfter: "75",
			counterpart: other,
		};
		expect(actionChange(merger)).toEqual({ before: "150 ALPHAX", after: "75 BETAX" });
		expect(actionChange({ ...merger, actionType: "demerger", quantityAfter: "30" })).toEqual({
			before: "150 ALPHAX",
			after: "150 ALPHAX + 30 BETAX",
		});
	});

	it("says only what was held when the ratio is not known yet", () => {
		expect(actionChange({ ...BONUS, quantityAfter: null })).toEqual({ held: "100 shares held going in" });
	});

	it("has a word for every kind, and makes one up readably for the rest", () => {
		expect(kindWord("consolidation")).toBe("Consolidation");
		expect(kindWord("share_credit")).toBe("Shares credited");
		expect(kindWord("rights_issue")).toBe("Rights issue");
		expect(kindWord("")).toBe("Change");
	});
});

describe("where an action was confirmed", () => {
	it("says the market's sources first, NSE's prices as its own after its announcement", () => {
		expect(sourcesWords(["nse_prices", "nse_feed"])).toBe(
			"Confirmed by NSE’s announcement and its prices",
		);
		expect(sourcesWords(["nse_prices", "broker_credit"])).toBe(
			"Confirmed by NSE’s prices and a broker’s share credit",
		);
		expect(sourcesWords(["holdings", "nse_isin_change", "superadmin"])).toBe(
			"Confirmed by the share’s new code on NSE, a broker’s holdings statement and Kosh’s team",
		);
		// A share only BSE lists: its prices come first, then the broker's credit.
		expect(sourcesWords(["broker_credit", "bse_prices"])).toBe(
			"Confirmed by BSE’s prices and a broker’s share credit",
		);
	});

	it("says nothing when no source is listed", () => {
		expect(sourcesWords([])).toBeNull();
	});
});
