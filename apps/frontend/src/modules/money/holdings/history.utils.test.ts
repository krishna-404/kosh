import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { describe, expect, it } from "vitest";
import { historyFilters, historyLine, historyNote, inFilter } from "./history.utils";

const at = { date: "2024-06-03", accountId: "a", accountLabel: "Anil · Zerodha" };
const ALPHAX = { id: "i1", symbol: "ALPHAX", name: "Alpha Ltd", isin: null };
const GAMMAX = { id: "i2", symbol: "GAMMAX", name: "Gamma Health Care", isin: null };

const trade: ShareEvent = { ...at, kind: "trade", side: "buy", quantity: "150", price: "430", value: "64500.00", of: null, charges: null };
const action = (over: Partial<Extract<ShareEvent, { kind: "action" }>>): ShareEvent => ({
	...at,
	kind: "action",
	actionType: "bonus",
	state: "applies",
	announcement: "Bonus 1:1",
	quantityBefore: "100",
	quantityAfter: "200",
	other: null,
	direction: null,
	...over,
});
const dividend = (over: Partial<Extract<ShareEvent, { kind: "dividend" }>>): ShareEvent => ({
	...at,
	kind: "dividend",
	quantity: "250",
	amountPerShare: "5",
	amount: "1250.00",
	capitalAmount: "0.00",
	counted: true,
	state: "open",
	receivedOn: null,
	...over,
});

describe("one script's history in words", () => {
	it("says what each thing did", () => {
		expect(historyLine(trade)).toBe("Bought 150 at ₹430");
		expect(historyLine({ ...trade, of: ALPHAX, side: "sell" })).toBe("Sold 150 ALPHAX at ₹430");
		expect(historyLine(action({}))).toBe("Bonus: 100 shares became 200");
		expect(historyLine(action({ quantityAfter: null }))).toBe("Bonus, on 100 shares held");
		expect(historyLine(action({ actionType: "extinguishment", quantityAfter: "0" }))).toBe(
			"Shares cancelled: 100 shares became none",
		);
		expect(historyLine(dividend({}))).toBe("Dividend of ₹5 a share on 250");
		expect(historyLine({ ...at, kind: "credit", quantity: "100" })).toBe(
			"100 shares put in by the broker, without a trade",
		);
	});

	it("tells a merger from each company's side", () => {
		const merger = { actionType: "merger", quantityBefore: "31", quantityAfter: "356" };
		expect(historyLine(action({ ...merger, other: GAMMAX, direction: "out" }))).toBe(
			"Merged into Gamma Health Care: 31 shares became 356 of it",
		);
		expect(historyLine(action({ ...merger, other: ALPHAX, direction: "in" }))).toBe(
			"From Alpha Ltd’s merger: 31 of its shares became 356",
		);
		const demerger = { actionType: "demerger", quantityBefore: "100", quantityAfter: "50" };
		expect(historyLine(action({ ...demerger, other: GAMMAX, direction: "out" }))).toBe(
			"Demerger: 50 shares of Gamma Health Care added",
		);
		expect(historyLine(action({ ...demerger, other: ALPHAX, direction: "in" }))).toBe(
			"Demerged from Alpha Ltd: 50 shares for its 100",
		);
	});

	it("notes a trade's charges, what is not counted yet, and what became of a dividend", () => {
		expect(historyNote(action({ state: "review" }))).toBe("Being checked by Kosh’s team — not counted yet");
		expect(historyNote(action({}))).toBeNull();
		expect(historyNote(trade)).toBeNull();
		expect(historyNote({ ...trade, charges: "64.52" })).toBe("₹64.52 in charges");
		expect(historyNote(dividend({}))).toBeNull();
		expect(historyNote(dividend({ state: "received", receivedOn: "2024-08-20" }))).toBe("Reached the bank on 20 Aug 2024");
		expect(historyNote(dividend({ state: "missing", counted: false }))).toBe("Your own record · Marked as never received");
		expect(historyNote(dividend({ capitalAmount: "300.00" }))).toBe("₹300 of it capital paid back");
	});

	it("offers only the kinds there are, and keeps a broker's credit with the trades", () => {
		const credit: ShareEvent = { ...at, kind: "credit", quantity: "100" };
		expect(historyFilters([trade, action({})])).toEqual(["all", "trades", "actions"]);
		expect(historyFilters([])).toEqual(["all"]);
		expect(inFilter(credit, "trades")).toBe(true);
		expect(inFilter(dividend({}), "actions")).toBe(false);
		expect(inFilter(dividend({}), "all")).toBe(true);
	});
});
