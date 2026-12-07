import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateLedgerBalances } from "../ledger-validator.js";
import { parseZerodhaLedger } from "./ledger.js";
import { classifyZerodhaLedgerLine } from "./ledger-classifier.js";

const FIXTURE = readFileSync(new URL("./__fixtures__/ledger.csv", import.meta.url), "utf8");

describe("parseZerodhaLedger", () => {
	it("parses rows and balance anchors", () => {
		const res = parseZerodhaLedger(FIXTURE);
		expect(res.errors).toEqual([]);
		expect(res.rows).toHaveLength(10);
		expect(res.meta.openingBalance).toBe("0.000000");
		expect(res.meta.closingBalance).toBe("0.000000");
		expect(res.meta.postingDateSpan).toEqual({ from: "2025-09-01", to: "2025-12-28" });
		expect(res.meta.voucherTypes.sort()).toEqual([
			"Bank Payments",
			"Bank Receipts",
			"Book Voucher",
			"Journal Entry",
		]);
	});

	it("handles quoted narrations containing commas", () => {
		const res = parseZerodhaLedger(FIXTURE);
		const payout = res.rows.find((r) => r.particulars.startsWith("Instant Payout"));
		expect(payout?.particulars).toContain("DEMO BANK LTD, 0000111122");
	});
});

describe("classifyZerodhaLedgerLine", () => {
	const rows = parseZerodhaLedger(FIXTURE).rows;
	const byStart = (prefix: string) => {
		const row = rows.find((r) => r.particulars.startsWith(prefix));
		if (!row) throw new Error(`No fixture row starting with ${prefix}`);
		return classifyZerodhaLedgerLine(row);
	};

	it("classifies deposits", () => {
		expect(byStart("Funds added using UPI")).toMatchObject({
			classification: "external_deposit",
			confidence: "high",
			rule: "funds_added",
		});
	});

	it("classifies payouts with reference extraction", () => {
		expect(byStart("Instant Payout")).toMatchObject({
			classification: "external_withdrawal",
			confidence: "high",
			reference: "abc123def4",
			rule: "payout",
		});
	});

	it("classifies quarterly settlement returns as withdrawals", () => {
		expect(byStart("Funds transferred back")).toMatchObject({
			classification: "external_withdrawal",
			reference: "4927f683ab",
			rule: "quarterly_settlement",
		});
		expect(byStart("Funds auto-settled")).toMatchObject({
			classification: "external_withdrawal",
			rule: "auto_settled",
		});
	});

	it("classifies trade settlements as internal with settlement number", () => {
		expect(byStart("Net settlement")).toMatchObject({
			classification: "trade_settlement",
			reference: "2025100",
		});
	});

	it("classifies charges with type and symbol attribution", () => {
		expect(byStart("DP Charges")).toMatchObject({
			classification: "charge",
			chargeType: "dp_charge",
			symbol: "ALPHAX",
		});
		expect(byStart("AMC for Demat")).toMatchObject({
			classification: "charge",
			chargeType: "amc",
		});
	});

	// Wording as Console writes it (lines made up, amounts synthetic).
	const line = (particulars: string, costCenter: string, voucherType: string) =>
		classifyZerodhaLedgerLine({
			row: 1,
			particulars,
			postingDate: "2022-04-06",
			costCenter,
			voucherType,
			debit: "10.000000",
			credit: "0.000000",
			netBalance: "0.000000",
		});

	it("reads an F&O day's net as F&O, in either wording, and only on the F&O segment", () => {
		expect(line("Net obligation for Equity F&O", "NSE-F&O - Z", "Book Voucher")).toMatchObject({
			classification: "fno",
			rule: "fno_obligation",
		});
		expect(line("Net obligation for NSE Equity F&O", "NSE-F&O - Z", "Book Voucher")).toMatchObject({
			classification: "fno",
		});
		expect(
			line("Call and Trade charges(Auto Square Off) for 2022-04-06", "NSE-F&O - Z", "Journal Entry"),
		).toMatchObject({ classification: "fno", rule: "fno_call_and_trade" });
		// The same words on the equity segment are not taken on trust.
		expect(line("Net obligation for Equity F&O", "NSE-EQ - Z", "Book Voucher").classification).toBeNull();
	});

	it("reads older settlement lines with doubled spaces", () => {
		expect(
			line("Net settlement  for  NSE-Equity with settlement number: 2020234", "NSE-EQ - Z", "Book Voucher"),
		).toMatchObject({ classification: "trade_settlement", reference: "2020234" });
	});

	it("reads delayed payment charges as interest", () => {
		expect(line("Delayed payment charges for May - 2025", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "interest",
			rule: "delayed_payment",
		});
	});

	it("reads the payment gateway's fee, and its reversal, as a charge", () => {
		expect(byStart("Reversal of payment gateway")).toMatchObject({
			classification: "charge",
			rule: "payment_gateway",
		});
		expect(line("Being payment gateway charges debited for AB1234", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "charge",
			rule: "payment_gateway",
		});
	});

	it("reads F&O brokerage, brokerage and SEBI's fee charged or given back on their own lines", () => {
		expect(line("Brokerage for F&O trades on 2023-12-29", "NSE-F&O - Z", "Journal Entry")).toMatchObject({
			classification: "fno",
			rule: "fno_brokerage",
		});
		expect(line("Reversal of F&O Brokerage for 2023-12-29", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "fno",
		});
		expect(line("Reversal of Brokerage for 2021-11-04", "NSE-F&O - Z", "Journal Entry")).toMatchObject({
			classification: "fno",
			rule: "fno_trading_fee",
		});
		expect(line("Reversal of Brokerage for 2021-11-04", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "charge",
			chargeType: "brokerage",
		});
		// Zerodha's own spacing: two spaces before "for".
		expect(line("Reversal of Brokerage  for 2021-11-04", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "charge",
			chargeType: "brokerage",
		});
		expect(line("Reversal of Brokerage  for 2021-11-04", "", "Journal Entry")).toMatchObject({
			classification: "charge",
		});
		expect(line("SEBI turnover fees for 01/04/2021 to 04/05/2021", "NSE-EQ - Z", "Journal Entry")).toMatchObject({
			classification: "charge",
			chargeType: "sebi_fee",
			rule: "trading_fee",
		});
	});

	it("refuses to guess on unknown narrations", () => {
		expect(line("Something Console never wrote before", "NSE-EQ - Z", "Journal Entry")).toEqual({
			classification: null,
			confidence: "low",
			rule: "unmatched",
		});
	});
});

describe("validateLedgerBalances", () => {
	it("reproduces the running balance exactly on the fixture", () => {
		const res = parseZerodhaLedger(FIXTURE);
		const v = validateLedgerBalances(res.rows, res.meta);
		expect(v.errors).toEqual([]);
		expect(v.ok).toBe(true);
		expect(v.warnings).toEqual([]);
	});

	it("allows the spreadsheet's four-place rounding, but not a missing line", () => {
		// Console's spreadsheet writes 0.00004 + 2100.00004 as 2100.0001 — its
		// own running balance is right, each cell is rounded.
		const meta = { openingBalance: "0.0889", closingBalance: "31.6998", postingDateSpan: null, voucherTypes: [] };
		const at = (row: number, debit: string, credit: string, netBalance: string) => ({
			row,
			particulars: "x",
			postingDate: "2026-04-09",
			costCenter: "NSE-EQ - Z",
			voucherType: "Book Voucher",
			debit,
			credit,
			netBalance,
		});
		const lines = [at(1, "0.0", "2100.0", "2100.0889"), at(2, "2068.3892", "0.0", "31.6998")];
		expect(validateLedgerBalances(lines, meta).errors).toEqual([]);
		// A line of a rupee gone missing is far past rounding.
		const short = [at(1, "0.0", "2100.0", "2100.0889"), at(2, "2068.3892", "0.0", "30.6998")];
		expect(validateLedgerBalances(short, meta).ok).toBe(false);
	});

	it("fails the whole file on a single tampered balance", () => {
		const tampered = FIXTURE.replace("49985.310000", "49985.310001");
		const res = parseZerodhaLedger(tampered);
		const v = validateLedgerBalances(res.rows, res.meta);
		expect(v.ok).toBe(false);
		expect(v.errors[0]?.code).toBe("balance_mismatch");
		expect(v.errors[0]?.message).toContain("DP Charges");
	});

	it("fails on a missing (deleted) row — the gap shows up as a mismatch", () => {
		const withoutDeposit = FIXTURE.split("\n")
			.filter((l) => !l.startsWith("Funds added using NEFT"))
			.join("\n");
		const res = parseZerodhaLedger(withoutDeposit);
		const v = validateLedgerBalances(res.rows, res.meta);
		expect(v.ok).toBe(false);
	});

	it("requires the opening anchor", () => {
		const noOpening = FIXTURE.split("\n")
			.filter((l) => !l.startsWith("Opening Balance"))
			.join("\n");
		const res = parseZerodhaLedger(noOpening);
		const v = validateLedgerBalances(res.rows, res.meta);
		expect(v.ok).toBe(false);
		expect(v.errors[0]?.message).toContain("Opening Balance");
	});

	it("warns (not fails) on non-monotonic posting dates", () => {
		// Swap two data lines to break date order while keeping balances a
		// prefix-consistent chain is impossible — so build a tiny 2-row file.
		const tiny = [
			"particulars,posting_date,cost_center,voucher_type,debit,credit,net_balance",
			"Opening Balance,,,,,,0.000000",
			"Funds added using UPI,2025-09-02,NSE-EQ - Z,Bank Receipts,0.000000,10.000000,10.000000",
			"Funds added using UPI,2025-09-01,NSE-EQ - Z,Bank Receipts,0.000000,5.000000,15.000000",
			"Closing Balance,,,,,,15.000000",
		].join("\n");
		const res = parseZerodhaLedger(tiny);
		const v = validateLedgerBalances(res.rows, res.meta);
		expect(v.ok).toBe(true);
		expect(v.warnings).toHaveLength(1);
	});
});
