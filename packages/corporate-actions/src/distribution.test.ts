import { describe, expect, it } from "vitest";
import { capitalPerUnit, readDistribution } from "./distribution.js";

// The wording REITs and InvITs used on NSE between 2023 and 2026.
describe("a REIT's or InvIT's distribution", () => {
	it.each([
		[
			"words before each amount",
			"Distribution - Rs 5.20 Per Unit Consists Of Interst Amount - Rs 1.28 Per Unit/Dividend - Rs 1.54 Per Unit/ Repayment Of Spv Level Debt - Rs 2.38 Per Unit",
			"5.20",
			[
				["interest", "1.28"],
				["dividend", "1.54"],
				["capital", "2.38"],
			],
		],
		[
			"words after each amount",
			"Distribution - Rs 3.6962 Per Unit Consists Of Re. 0.1129 Per Unit As Dividend/Rs. 1.1621 Per Unit As Interest/ Rs. 2.4182 Per Unit As Return Of Capital",
			"3.6962",
			[
				["dividend", "0.1129"],
				["interest", "1.1621"],
				["capital", "2.4182"],
			],
		],
		[
			"parts joined by And",
			"Distribution - Rs 1.556 Consists Of Rs 1.388 In The Form Of Dividend And Re 0.030 In The Form Of Interest And Re 0.138 In The Form Repayment Of Capital",
			"1.556",
			[
				["dividend", "1.388"],
				["interest", "0.030"],
				["capital", "0.138"],
			],
		],
		[
			"an And inside one part",
			"Distribution - Rs 4.60 Per Unit Consisting Of Interest - Rs 1.66 Per Unit/ Repayment Of Spv Debt And Ncds - Rs 2.38 Per Unit/ Dividend - Re 0.51 Per Unit/ Interest On Fixed Deposit - Re 0.05 Per Unit",
			"4.60",
			[
				["interest", "1.66"],
				["capital", "2.38"],
				["dividend", "0.51"],
				["interest", "0.05"],
			],
		],
		[
			"nothing between the parts",
			"Distribution - Rs 2.45 Per Unit Consisting Of Interest - Rs 2.31 Per Unit Principal Payment - Re 0.11 Per Unit Other Income - Re 0.03 Per Unit",
			"2.45",
			[
				["interest", "2.31"],
				["capital", "0.11"],
				["other", "0.03"],
			],
		],
		[
			"a date inside a part, and the shortened 'Distributn'",
			"Distributn - Rs 3.649 Per Unit Consists Of Interest- Rs 1.8475 Per Unit/Dividend - Re 0.9003 Per Unit/ Dividend For Apr 01 To Apr 15, 2025 - Re 0.6669 /Return Of Capital Re 0.2343 Per Unit",
			"3.649",
			[
				["interest", "1.8475"],
				["dividend", "0.9003"],
				["dividend", "0.6669"],
				["capital", "0.2343"],
			],
		],
		[
			"a total without a rupee sign",
			"Distribution - 3.04316 Consisting Of Interest Rs 3.04013 Per Unit / Other Income - Rs 0.00303",
			"3.04316",
			[
				["interest", "3.04013"],
				["other", "0.00303"],
			],
		],
		[
			"one kind for the whole",
			"Distribution - Rs 1.99 Per Unit In The Form Of Interest",
			"1.99",
			[["interest", "1.99"]],
		],
		[
			"only its part, no total",
			"Distribution - Interest Re 0.24 Per Unit",
			"0.24",
			[["interest", "0.24"]],
		],
	])("reads %s", (_, text, total, parts) => {
		const read = readDistribution(text);
		expect(read.amountPerUnit).toBe(total);
		expect(read.parts?.map((p) => [p.kind, p.amountPerUnit])).toEqual(parts);
	});

	it("keeps the total but not parts that do not add up to it", () => {
		const read = readDistribution(
			"Distribution - Rs 2.43 Per Unit Consists Of Interest - Rs 2.42/Other Income - Re 0.10",
		);
		expect(read).toEqual({ amountPerUnit: "2.43", parts: null });
	});

	it("takes a distribution announced without its parts as a whole", () => {
		expect(readDistribution("Distribution - Rs 3 Per Unit")).toEqual({
			amountPerUnit: "3",
			parts: null,
		});
	});

	it("says how much of each unit's payment is capital coming back", () => {
		const { parts } = readDistribution(
			"Distribution - Rs 2.6123 Per Unit Consists Of Interest- Rs 1.3082 Per Unit/Dividend - Re 0.6011 Per Unit/Return Of Capital Re 0.7030 Per Unit",
		);
		expect(capitalPerUnit(parts)).toBeCloseTo(0.703, 6);
		expect(capitalPerUnit(null)).toBe(0);
	});
});
