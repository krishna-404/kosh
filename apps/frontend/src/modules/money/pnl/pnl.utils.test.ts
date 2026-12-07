import type { PnlScript } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { describe, expect, it } from "vitest";
import { partLines, sidesOf, splitWords } from "./pnl.utils";

const script = (symbol: string, made: string, parts: Partial<PnlScript> = {}): PnlScript => ({
	instrumentId: symbol,
	symbol,
	name: symbol,
	sector: null,
	assetAccountId: null,
	made,
	realised: "0.00",
	unrealised: made,
	dividends: "0.00",
	charges: "0.00",
	held: true,
	costKnown: true,
	...parts,
});

describe("partLines", () => {
	const parts = {
		realised: "4000.00",
		unrealised: "4000.00",
		dividends: "300.00",
		interest: "0.00",
		charges: "50.00",
		fno: null,
		other: "0.20",
	};

	it("lists sales and holdings always, the rest only when they are something, charges as a loss", () => {
		expect(partLines(parts)).toEqual([
			{ key: "realised", amount: 4000 },
			{ key: "unrealised", amount: 4000 },
			{ key: "dividends", amount: 300 },
			{ key: "charges", amount: -50 },
		]);
	});

	it("adds up to the total when every line is there", () => {
		const lines = partLines({ ...parts, interest: "-40.00", fno: "-2000.00", other: "60.00" });
		expect(lines.map((l) => l.key)).toEqual([
			"realised",
			"unrealised",
			"dividends",
			"interest",
			"fno",
			"charges",
			"other",
		]);
		// 4,000 + 4,000 + 300 − 40 − 2,000 − 50 + 60
		expect(lines.reduce((sum, l) => sum + l.amount, 0)).toBe(6270);
	});

	it("names F&O whenever the server sends it, even at nothing", () => {
		expect(partLines({ ...parts, fno: "0.00" }).some((l) => l.key === "fno")).toBe(true);
	});
});

describe("sidesOf", () => {
	it("puts the biggest loss and the biggest gain first, and what came to nothing in neither", () => {
		const sides = sidesOf([
			script("A", "-100.00"),
			script("B", "2500.00"),
			script("C", "0.20"),
			script("D", "-900.00"),
			script("E", "40.00"),
		]);
		expect(sides.lost.map((s) => s.symbol)).toEqual(["D", "A"]);
		expect(sides.made.map((s) => s.symbol)).toEqual(["B", "E"]);
	});
});

describe("splitWords", () => {
	it("says each part that is something, signed", () => {
		expect(
			splitWords({ realised: "4000.00", unrealised: "3000.00", dividends: "300.00" }),
		).toBe("+₹4,000 from sales · +₹3,000 on what’s held · ₹300 in dividends");
		expect(splitWords({ realised: "0.00", unrealised: "-1250.00", dividends: "0.00" })).toBe(
			"−₹1,250 on what’s held",
		);
	});
});
