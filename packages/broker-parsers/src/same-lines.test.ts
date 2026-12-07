import { describe, expect, it } from "vitest";
import { type MoneyLine, sameLinesElsewhere } from "./same-lines";

const line = (id: string, over: Partial<MoneyLine> = {}): MoneyLine => ({
	id,
	date: "2024-04-01",
	narration: "Funds added using UPI",
	amount: "50000.00",
	...over,
});

describe("the same ledger lines through a second export", () => {
	it("a deposit already in under other words is the same deposit", () => {
		const existing = [line("api", { narration: "Funds Deposited" })];
		const fresh = [line("1", { narration: "Transfer from my bank" })];
		expect(sameLinesElsewhere(fresh, fresh, existing)).toEqual(new Set(["1"]));
	});

	it("a line the file shares with what is in is the file's own, and stands for nothing else", () => {
		// Two ₹15.34 DP charges on one day: one is in already, the other is new.
		const existing = [line("x", { narration: "DP charges", amount: "-15.34" })];
		const file = [
			line("1", { narration: "DP charges", amount: "-15.34" }),
			line("2", { narration: "DP charges", amount: "-15.34" }),
		];
		expect(sameLinesElsewhere([file[1] as MoneyLine], file, existing)).toEqual(new Set());
	});

	it("each line in stands for one new line at most; another day or amount is another line", () => {
		const existing = [line("x", { narration: "Funds Deposited" })];
		const fresh = [line("1"), line("2"), line("3", { date: "2024-04-02" }), line("4", { amount: "50000.01" })];
		expect(sameLinesElsewhere(fresh, fresh, existing)).toEqual(new Set(["1"]));
	});
});
