import { describe, expect, it } from "vitest";
import { chargeOfLine } from "./charges.js";
import type { LedgerLine } from "./rows.js";

const line = (particulars: string, voucherType: string, debit = "15.930000"): LedgerLine => ({
	row: 1,
	particulars,
	postingDate: "2024-03-12",
	costCenter: "",
	voucherType,
	debit,
	credit: "0.000000",
	netBalance: "0.000000",
});

describe("chargeOfLine", () => {
	it("reads a Zerodha DP charge with its share, and the demat account's yearly fee", () => {
		expect(chargeOfLine("dp_charges", line("DP Charges for Sale of INFY on 12/03/2024", "Journal Entry"))).toEqual({
			kind: "dp_charge",
			symbol: "INFY",
		});
		expect(chargeOfLine("demat_amc", line("AMC for Demat Account for the quarter", "Journal Entry"))).toEqual({
			kind: "amc",
			symbol: null,
		});
	});

	it("reads Dhan's by its own rules", () => {
		expect(chargeOfLine("dhan_dp_charges", line("DP charges", "DP Transaction Charges"))).toEqual({
			kind: "dp_charge",
			symbol: null,
		});
		expect(chargeOfLine("dhan_square_off_charges", line("Square off", "Intraday Square Off Charges"))).toEqual({
			kind: "other",
			symbol: null,
		});
	});

	it("takes a line a person classified, or one in Kosh's own layout, as other", () => {
		expect(chargeOfLine("answered", line("Call and trade", "Journal Entry"))).toEqual({ kind: "other", symbol: null });
		// The rule named must be the one that fires again: anything else is not trusted.
		expect(chargeOfLine("demat_amc", line("DP Charges for Sale of INFY", "Journal Entry"))).toEqual({
			kind: "other",
			symbol: null,
		});
	});
});
