import type { Charges } from "@connected-repo/zod-schemas/kosh/charges.zod";
import { describe, expect, it } from "vitest";
import { splitCharges } from "./charges.utils";

const kind = (k: Charges["kinds"][number]["kind"], amount: string, worked = false) => ({ kind: k, amount, worked });

describe("splitCharges", () => {
	it("puts taxes and exchange fees on one side, what the broker sets on the other", () => {
		const split = splitCharges([
			kind("stt", "5169.20", true),
			kind("dp_charge", "502.00"),
			kind("stamp_duty", "445.10", true),
			kind("brokerage", "391.40", true),
			kind("exchange_txn", "162.00", true),
			kind("gst", "101.30", true),
			kind("other", "24.00"),
			kind("sebi_fee", "5.10", true),
		]);
		expect(split.law.total).toBeCloseTo(5882.7, 2);
		expect(split.law.worked).toBe(true);
		expect(split.cut.total).toBeCloseTo(917.4, 2);
		expect(split.cut.worked).toBe(true);
		expect(split.cut.kinds.map((k) => k.kind)).toEqual(["dp_charge", "brokerage", "other"]);
	});

	it("leaves nothing to cut when every charge is set by law", () => {
		const split = splitCharges([kind("stt", "100.00"), kind("brokerage", "0.00")]);
		expect(split.cut.total).toBe(0);
		expect(split.cut.worked).toBe(false);
		expect(split.cut.kinds).toEqual([]);
	});

	it("orders what can be cut, largest first, whatever order it came in", () => {
		const split = splitCharges([kind("amc", "88.50"), kind("brokerage", "240.00"), kind("dp_charge", "120.00")]);
		expect(split.cut.kinds.map((k) => k.kind)).toEqual(["brokerage", "dp_charge", "amc"]);
		expect(split.law.total).toBe(0);
	});
});
