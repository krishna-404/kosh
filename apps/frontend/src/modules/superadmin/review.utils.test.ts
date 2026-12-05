import type { ReviewItem } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { describe, expect, it } from "vitest";
import {
	costPercentText,
	factorWords,
	holdingKindOf,
	isRefused,
	itemHeadline,
	noteProblem,
	parseCostPercent,
	parseFactor,
	searchable,
	type TermsForm,
	termsFormFrom,
	termsFrom,
} from "./review.utils";

const alpha = { id: "i1", symbol: "ALPHAX", name: "Alpha Industries", isin: "INE000A01011" };
const beta = { id: "i2", symbol: "BETAX", name: "Beta Holdings", isin: "INE000B01019" };

const ITEM: ReviewItem = {
	actionId: "ca1",
	share: alpha,
	actionType: "bonus",
	exDate: "2024-06-03",
	recordDate: "2024-06-03",
	quantityFactor: "2",
	amountPerShare: null,
	rawText: "Bonus 1:1",
	source: "nse",
	state: "review",
	stateReason: "Only NSE's announcement so far",
	confirmations: [{ source: "nse_feed", factor: 2, detail: "Bonus 1:1" }],
	counterpart: null,
	costFraction: null,
	accountsHolding: 3,
	reviewedBy: null,
	reviewedAt: null,
	reviewNote: null,
};

const FORM: TermsForm = {
	share: alpha,
	actionType: "bonus",
	exDate: "2024-06-03",
	factor: "2",
	counterpart: null,
	costPercent: "",
	note: "Board approved a 1:1 bonus",
};

describe("the ratio in words", () => {
	it("says what one share becomes", () => {
		expect(factorWords(2, "bonus")).toBe("1 share becomes 2");
		expect(factorWords(1.5, "bonus")).toBe("1 share becomes 1.5");
		expect(factorWords(10, "split")).toBe("1 share becomes 10");
	});

	it("turns a consolidation round: ten shares become one", () => {
		expect(factorWords(0.1, "consolidation")).toBe("10 shares become 1");
		expect(factorWords(0.4, "consolidation")).toBe("1 share becomes 0.4");
	});

	it("says shares cancelled become none, whatever the factor", () => {
		expect(factorWords(0, "extinguishment")).toBe("Every share is cancelled; nothing is paid");
	});

	it("names the other company for a merger or demerger", () => {
		expect(factorWords(0.5, "merger", "BETAX")).toBe("1 share becomes 0.5 BETAX");
		expect(factorWords(0.5, "merger")).toBe("1 share becomes 0.5 of the other company");
		expect(factorWords(0.2, "demerger", "NEWCO")).toBe("1 share stays, plus 0.2 NEWCO");
	});

	it("says when the ratio is not known", () => {
		expect(factorWords(null, "bonus")).toBe(REVIEW.ratioUnknown);
		expect(factorWords(0, "bonus")).toBe(REVIEW.ratioUnknown);
	});
});

describe("what the desk sends", () => {
	it("searches only from two characters", () => {
		expect(searchable(" a ")).toBeUndefined();
		expect(searchable(" ab ")).toBe("ab");
	});

	it("knows a refusal for someone who isn't a reviewer", () => {
		expect(isRefused({ status: 403, message: "Super-admin access required" })).toBe(true);
		expect(isRefused({ status: 429 })).toBe(false);
		expect(isRefused(new Error("offline"))).toBe(false);
		expect(isRefused(null)).toBe(false);
	});

	it("takes a factor the server takes, and a percentage of the cost as a fraction", () => {
		expect(parseFactor(" 2 ")).toBe(2);
		expect(parseFactor("0.1")).toBe(0.1);
		for (const bad of ["", "0", "-1", "1:1", "abc", "100001"]) expect(parseFactor(bad)).toBeNull();
		expect(parseCostPercent("35")).toBe(0.35);
		expect(parseCostPercent("0")).toBe(0);
		for (const bad of ["", "-1", "101", "a"]) expect(parseCostPercent(bad)).toBeNull();
		expect(costPercentText("0.35")).toBe("35");
		expect(costPercentText("0.8476")).toBe("84.76");
		expect(costPercentText(null)).toBe("");
	});

	it("asks for a few words of what was read", () => {
		expect(noteProblem(" ok ")).toBe(REVIEW.terms.problems.note);
		expect(noteProblem("Read the board's filing")).toBeNull();
		expect(noteProblem("x".repeat(1001))).toBe(REVIEW.terms.problems.noteLong);
	});

	it("names an action in one line for a dialog", () => {
		expect(itemHeadline(ITEM)).toBe("Bonus · Ex-date 3 Jun 2024 · “Bonus 1:1”");
	});
});

describe("the terms form", () => {
	it("starts from what Kosh has", () => {
		expect(termsFormFrom(ITEM)).toEqual({ ...FORM, note: "" });
		expect(termsFormFrom(null).share).toBeNull();
	});

	it("takes the ratio a source points to, and leaves a kind it cannot apply as to be chosen", () => {
		const credit: ReviewItem = {
			...ITEM,
			actionType: "share_credit",
			quantityFactor: null,
			source: "evidence",
			confirmations: [{ source: "broker_credit", factor: 2 }],
		};
		expect(termsFormFrom(credit)).toMatchObject({ actionType: "", factor: "2" });
		expect(holdingKindOf("split")).toBe("split");
		expect(holdingKindOf("dividend")).toBe("");
	});

	it("sends only the fields the kind needs", () => {
		expect(termsFrom({ ...FORM, counterpart: beta, costPercent: "40" })).toEqual({
			ok: true,
			share: alpha,
			terms: {
				actionType: "bonus",
				exDate: "2024-06-03",
				quantityFactor: 2,
				note: "Board approved a 1:1 bonus",
			},
		});
		expect(
			termsFrom({
				...FORM,
				actionType: "demerger",
				factor: "0.2",
				counterpart: beta,
				costPercent: "40",
			}),
		).toEqual({
			ok: true,
			share: alpha,
			terms: {
				actionType: "demerger",
				exDate: "2024-06-03",
				quantityFactor: 0.2,
				counterpartInstrumentId: "i2",
				costFraction: 0.4,
				note: "Board approved a 1:1 bonus",
			},
		});
	});

	it("sends shares cancelled as becoming none, with no ratio to type", () => {
		expect(termsFrom({ ...FORM, actionType: "extinguishment", factor: "" })).toEqual({
			ok: true,
			share: alpha,
			terms: {
				actionType: "extinguishment",
				exDate: "2024-06-03",
				quantityFactor: 0,
				note: "Board approved a 1:1 bonus",
			},
		});
	});

	it("says what is missing, field by field", () => {
		const result = termsFrom({
			...FORM,
			share: null,
			actionType: "",
			exDate: "2024-02-30",
			factor: "0",
			note: "",
		});
		expect(result).toEqual({
			ok: false,
			problems: {
				share: REVIEW.terms.problems.share,
				actionType: REVIEW.terms.problems.kind,
				exDate: REVIEW.terms.problems.exDate,
				factor: REVIEW.terms.problems.factor,
				note: REVIEW.terms.problems.note,
			},
		});
	});

	it("needs the other company for a merger, and it can't be the same share", () => {
		const merger: TermsForm = { ...FORM, actionType: "merger", factor: "0.5" };
		expect(termsFrom(merger)).toEqual({
			ok: false,
			problems: { counterpart: REVIEW.terms.problems.counterpart },
		});
		expect(termsFrom({ ...merger, counterpart: alpha })).toEqual({
			ok: false,
			problems: { counterpart: REVIEW.terms.problems.counterpartSame },
		});
		expect(termsFrom({ ...merger, actionType: "demerger", counterpart: beta })).toEqual({
			ok: false,
			problems: { costPercent: REVIEW.terms.problems.cost },
		});
	});
});
