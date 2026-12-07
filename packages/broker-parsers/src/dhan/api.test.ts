import { describe, expect, it } from "vitest";
import { validateLedgerBalances } from "../ledger-validator.js";
import {
	dhanDate,
	dhanNumber,
	dhanSymbols,
	normaliseDhanHoldings,
	normaliseDhanLedger,
	normaliseDhanTrades,
} from "./api.js";
import { classifyDhanLedgerLine } from "./ledger-classifier.js";

// Synthetic answers in the shapes documented at docs.dhanhq.co/api/v2
// (statements/get-trade-history, statements/get-ledger-report,
// portfolio/get-holdings). No real account's data.

const fill = (over: Record<string, unknown> = {}) => ({
	dhanClientId: "1000000001",
	orderId: "112111182198",
	exchangeOrderId: "1100000012345678",
	exchangeTradeId: "50012345",
	transactionType: "BUY",
	exchangeSegment: "NSE_EQ",
	productType: "CNC",
	orderType: "LIMIT",
	customSymbol: "Infosys",
	securityId: "1594",
	tradedQuantity: 10,
	tradedPrice: 1450.35,
	isin: "INE009A01021",
	instrument: "EQUITY",
	sebiTax: 0.01,
	stt: 14.5,
	brokerageCharges: 0,
	serviceTax: 0.1,
	exchangeTransactionCharges: 0.43,
	stampDuty: 2.18,
	createTime: "2026-11-13 09:15:02",
	updateTime: "2026-11-13 09:15:03",
	exchangeTime: "2026-11-13 09:15:03",
	drvExpiryDate: "NA",
	drvOptionType: "NA",
	drvStrikePrice: 0,
	...over,
});

describe("dhanNumber and dhanDate", () => {
	it("turns JSON numbers and strings into decimal strings", () => {
		expect(dhanNumber(12.97)).toBe("12.97");
		expect(dhanNumber(10)).toBe("10");
		expect(dhanNumber(0.1 + 0.2)).toBe("0.3");
		expect(dhanNumber(1e-7)).toBe("0");
		expect(dhanNumber("25,000.00")).toBe("25000");
		expect(dhanNumber("-3.5")).toBe("-3.5");
		expect(dhanNumber("NA")).toBeNull();
		expect(dhanNumber(Number.NaN)).toBeNull();
	});

	it("reads each way Dhan writes a date", () => {
		expect(dhanDate("Nov 03, 2026")).toBe("2026-11-03");
		expect(dhanDate("Sept 3, 2026")).toBe("2026-09-03");
		expect(dhanDate("2026-11-13 09:15:03")).toBe("2026-11-13");
		expect(dhanDate("03-11-2026")).toBe("2026-11-03");
		expect(dhanDate("Feb 30, 2026")).toBeNull();
		expect(dhanDate("")).toBeNull();
	});
});

describe("normaliseDhanTrades", () => {
	it("keeps cash-market fills, with the symbol from holdings and charges summed", () => {
		const res = normaliseDhanTrades(
			[fill(), fill({ exchangeTradeId: "9", exchangeSegment: "NSE_FNO" }), fill({ exchangeSegment: "MCX_COMM" })],
			new Map([["1594", "INFY"]]),
		);
		expect(res.errors).toEqual([]);
		expect(res.rows).toHaveLength(1);
		expect(res.rows[0]).toMatchObject({
			symbol: "INFY",
			isin: "INE009A01021",
			tradeDate: "2026-11-13",
			exchange: "NSE",
			side: "buy",
			quantity: "10",
			price: "1450.35",
			brokerTradeId: "NSE_EQ:50012345",
			brokerOrderId: "112111182198",
			executedAt: "2026-11-13T09:15:03",
			charges: "17.22",
		});
		expect(res.meta.skipped).toEqual({ NSE_FNO: 1, MCX_COMM: 1 });
		expect(res.meta.tradeDateSpan).toEqual({ from: "2026-11-13", to: "2026-11-13" });
	});

	it("keeps NSE's and BSE's trade numbers apart", () => {
		const res = normaliseDhanTrades([fill(), fill({ exchangeSegment: "BSE_EQ" })]);
		expect(res.rows.map((r) => r.brokerTradeId)).toEqual(["NSE_EQ:50012345", "BSE_EQ:50012345"]);
		expect(res.rows[1]?.exchange).toBe("BSE");
	});

	it("falls back to Dhan's display name, and turns bad fills into row errors", () => {
		const res = normaliseDhanTrades([
			fill({ transactionType: "SELL", isin: "" }),
			fill({ exchangeTradeId: "", orderId: "" }),
			fill({ tradedQuantity: 0 }),
			fill({ transactionType: "X" }),
			fill({ exchangeTime: "NA", updateTime: "", createTime: "" }),
			fill({ isin: "BAD" }),
		]);
		expect(res.rows).toHaveLength(1);
		expect(res.rows[0]).toMatchObject({ symbol: "Infosys", isin: null, side: "sell" });
		expect(res.errors.map((e) => e.code)).toEqual([
			"missing_field",
			"bad_number",
			"bad_enum",
			"bad_date",
			"bad_isin",
		]);
	});
});

describe("normaliseDhanTrades on Dhan's real layout", () => {
	it("knows a row by its order when Dhan gives no trade number, and leaves share credits out", () => {
		const res = normaliseDhanTrades([
			fill({ exchangeTradeId: "0", orderId: "211261013325108", tradedPrice: 152.3468, exchangeTime: "2026-10-13T12:37:39", createTime: "NA", updateTime: "NA", orderType: null }),
			fill({ exchangeTradeId: "0", orderId: "211261013325109", exchangeSegment: "BSE_EQ" }),
			// A bonus/split/allotment: no order, price 0, midnight.
			fill({ exchangeTradeId: "0", orderId: "0", exchangeOrderId: "0", tradedPrice: 0, tradedQuantity: 1248, exchangeTime: "2025-10-10T00:00:00" }),
			// Shares that left without a trade (a merger's old shares): not a credit.
			fill({ exchangeTradeId: "0", orderId: "0", exchangeOrderId: "0", transactionType: "SELL", tradedPrice: 0, tradedQuantity: 40, exchangeTime: "2025-10-10T00:00:00" }),
		]);
		expect(res.errors).toEqual([]);
		expect(res.rows.map((r) => r.brokerTradeId)).toEqual([
			"NSE_EQ:order:211261013325108",
			"BSE_EQ:order:211261013325109",
		]);
		expect(res.rows[0]).toMatchObject({ price: "152.3468", tradeDate: "2026-10-13", executedAt: "2026-10-13T12:37:39" });
		expect(res.meta.skipped).toEqual({ SHARE_CREDIT: 1, SHARE_DEBIT: 1 });
		// Kept as evidence of the action, never as a purchase.
		expect(res.meta.credits).toEqual([
			expect.objectContaining({ date: "2025-10-10", quantity: "1248", exchange: "NSE" }),
		]);
		expect(res.rows[0]?.brokerSecurityId).toMatch(/^dhan:NSE_EQ:/);
	});
});

describe("normaliseDhanLedger", () => {
	// The shape a real Dhan ledger came in (December 2026): newest first; the
	// short kind in `narration`, the sentence in `voucherdesc`; then OPENING
	// and CLOSING lines with the amount in credit and runbal "0". Values made up.
	const line = (date: string, kind: string, words: string, debit: string, credit: string, runbal: string) => ({
		dhanClientId: "1000000001",
		narration: kind,
		voucherdate: date,
		exchange: "NSE_CASH",
		voucherdesc: words,
		vouchernumber: `V-${date}-${kind}`,
		debit,
		credit,
		runbal,
	});
	const real = [
		line("Nov 25, 2026", "Monthly Settlement", "Money transferred to your Bank Account due to Monthly Settlement", "5470.70", "0.00", "0.0"),
		line("Nov 21, 2026", "DP Transaction Charges", "Charges for Sell / Pledge / Unpledge in your Demat Account", "14.75", "0.00", "5470.70"),
		line("Nov 20, 2026", "Trades Executed", "Trades Executed for the Day in Equity Cash", "0.00", "5990.20", "5485.45"),
		line("Nov 14, 2026", "Trades Executed", "Trades Executed for the Day in Equity Cash", "14519.50", "0.00", "-504.75"),
		line("Nov 03, 2026", "Funds Withdrawal", "Money withdrawn to your Bank Account", "11000.0", "0.00", "14014.75"),
		line("Nov 03, 2026", "Funds Deposited", "Money added to your Trading Account", "0.00", "25000.0", "25014.75"),
		line("Oct 25, 2026", "CLOSING BALANCE", "CLOSING BALANCE", "0.00", "-0.0", "0"),
		line("Oct 31, 2026", "OPENING BALANCE", "OPENING BALANCE", "0.00", "14.750000000000002", "0"),
	];

	it("reads Dhan's real layout: newest first, opening in credit, kind and words apart", () => {
		const res = normaliseDhanLedger(real);
		expect(res.errors).toEqual([]);
		expect(res.meta.openingBalance).toBe("14.75");
		expect(res.meta.closingBalance).toBe("0");
		expect(res.meta.postingDateSpan).toEqual({ from: "2026-11-03", to: "2026-11-25" });
		expect(res.rows.map((r) => [r.postingDate, r.voucherType])).toEqual([
			["2026-11-03", "Funds Deposited"],
			["2026-11-03", "Funds Withdrawal"],
			["2026-11-14", "Trades Executed"],
			["2026-11-20", "Trades Executed"],
			["2026-11-21", "DP Transaction Charges"],
			["2026-11-25", "Monthly Settlement"],
		]);
		expect(res.rows[0]?.particulars).toBe("Money added to your Trading Account");
		expect(validateLedgerBalances(res.rows, res.meta).ok).toBe(true);
	});

	it("takes the docs' layout too: oldest first, kind in voucherdesc, opening worked out", () => {
		const docs = [
			{ narration: "FUNDS DEPOSITED", voucherdate: "Nov 03, 2026", exchange: "ALL", voucherdesc: "PAYIN", debit: "0.00", credit: "25000.00", runbal: "26000.00" },
			{ narration: "FUNDS WITHDRAWN", voucherdate: "Nov 20, 2026", exchange: "ALL", voucherdesc: "PAYOUT", debit: "5000.00", credit: "0.00", runbal: "21000.00" },
		];
		const res = normaliseDhanLedger(docs);
		expect(res.meta.openingBalance).toBe("1000.000000");
		expect(res.rows.map((r) => r.voucherType)).toEqual(["PAYIN", "PAYOUT"]);
		expect(validateLedgerBalances(res.rows, res.meta).ok).toBe(true);
		expect(res.rows.map((r) => classifyDhanLedgerLine(r).classification)).toEqual([
			"external_deposit",
			"external_withdrawal",
		]);
	});

	it("lets the balance check catch a missing line", () => {
		const res = normaliseDhanLedger(real.filter((l) => l.narration !== "DP Transaction Charges"));
		expect(validateLedgerBalances(res.rows, res.meta).ok).toBe(false);
	});

	it("classifies every kind a real Dhan ledger had, and only in the right direction", () => {
		const res = normaliseDhanLedger(real);
		expect(res.rows.map((r) => classifyDhanLedgerLine(r).classification)).toEqual([
			"external_deposit",
			"external_withdrawal",
			"trade_settlement",
			"trade_settlement",
			"charge",
			"external_withdrawal",
		]);
		const deposit = res.rows[0] as (typeof res.rows)[number];
		// A "deposit" that takes money out, or a charge given back, is a question.
		expect(classifyDhanLedgerLine({ ...deposit, debit: "5", credit: "0" }).classification).toBeNull();
		const dp = res.rows[4] as (typeof res.rows)[number];
		expect(classifyDhanLedgerLine({ ...dp, debit: "0", credit: "14.75" }).classification).toBeNull();
		expect(classifyDhanLedgerLine({ ...dp, voucherType: "Interest On Funds" }).classification).toBeNull();
	});

	it("keeps F&O's bills and square-off charges apart as F&O, by segment or by words", () => {
		const rows = normaliseDhanLedger(real).rows;
		const cash = rows[2] as (typeof rows)[number];
		expect(cash.voucherType).toBe("Trades Executed");
		const fno = (over: Partial<typeof cash>) => classifyDhanLedgerLine({ ...cash, ...over }).classification;
		// The cash market's own bill stays a trade's money.
		expect(fno({})).toBe("trade_settlement");
		// A bill on the F&O segment, either way the money went.
		expect(fno({ costCenter: "NSE_FNO" })).toBe("fno");
		expect(fno({ costCenter: "BSE_FNO", debit: "800", credit: "0" })).toBe("fno");
		// Said in the words when the exchange doesn't.
		expect(fno({ particulars: "Trades Executed for the Day in Equity Derivatives" })).toBe("fno");
		expect(fno({ voucherType: "Intraday Square Off Charges", costCenter: "NSE_FNO", debit: "23.6", credit: "0" })).toBe(
			"fno",
		);
		// Money in or out of the account is that, whatever segment it names.
		const deposit = rows[0] as (typeof rows)[number];
		expect(classifyDhanLedgerLine({ ...deposit, costCenter: "NSE_FNO" }).classification).toBe("external_deposit");
	});
});

describe("normaliseDhanHoldings", () => {
	it("counts delivered, T1 and margin-funded shares, and maps security ids to symbols", () => {
		const json = [
			{ exchange: "ALL", tradingSymbol: "INFY", securityId: "1594", isin: "INE009A01021", totalQty: 12, dpQty: 10, t1Qty: 2, mtf_qty: 3, mtf_t1_qty: 0, availableQty: 12, collateralQty: 0, avgCostPrice: 1450.35, lastTradedPrice: 1500 },
			{ exchange: "ALL", tradingSymbol: "GONE", securityId: "7", isin: "INE000A01011", totalQty: 0, avgCostPrice: 10 },
		];
		const res = normaliseDhanHoldings(json, "2026-12-05");
		expect(res.errors).toEqual([]);
		expect(res.rows).toEqual([
			{ row: 1, symbol: "INFY", isin: "INE009A01021", quantity: "15.000000", averagePrice: "1450.35", previousClose: null, sector: null },
		]);
		expect(res.meta.asOf).toBe("2026-12-05");
		expect(dhanSymbols(json).get("1594")).toBe("INFY");
	});
});
