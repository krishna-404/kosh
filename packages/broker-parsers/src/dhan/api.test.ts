import { describe, expect, it } from "vitest";
import { validateZerodhaLedgerBalances } from "../zerodha/ledger-validator.js";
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
			fill({ exchangeTradeId: "" }),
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

describe("normaliseDhanLedger", () => {
	const lines = [
		{ narration: "FUNDS DEPOSITED", voucherdate: "Nov 03, 2026", exchange: "ALL", voucherdesc: "PAYIN", vouchernumber: "1", debit: "0.00", credit: "25000.00", runbal: "26000.00" },
		{ narration: "NSE EQ BILL 2026-11-13", voucherdate: "Nov 14, 2026", exchange: "NSE", voucherdesc: "BILL", vouchernumber: "2", debit: "14520.72", credit: "0.00", runbal: "11479.28" },
		{ narration: "FUNDS WITHDRAWN", voucherdate: "Nov 20, 2026", exchange: "ALL", voucherdesc: "PAYOUT", vouchernumber: "3", debit: "5000.00", credit: "0.00", runbal: "6479.28" },
	];

	it("works out the opening balance and passes the balance check", () => {
		const res = normaliseDhanLedger(lines);
		expect(res.errors).toEqual([]);
		expect(res.meta.openingBalance).toBe("1000.000000");
		expect(res.meta.closingBalance).toBe("6479.28");
		expect(res.meta.postingDateSpan).toEqual({ from: "2026-11-03", to: "2026-11-20" });
		expect(res.rows.map((r) => r.row)).toEqual([1, 2, 3]);
		expect(validateZerodhaLedgerBalances(res.rows, res.meta).ok).toBe(true);
	});

	it("takes the lines newest-first just as well", () => {
		const res = normaliseDhanLedger([...lines].reverse());
		expect(res.rows.map((r) => r.particulars)).toEqual(lines.map((l) => l.narration));
		expect(validateZerodhaLedgerBalances(res.rows, res.meta).ok).toBe(true);
	});

	it("uses Dhan's own opening and closing lines when it sends them", () => {
		const res = normaliseDhanLedger([
			{ narration: "Opening Balance", voucherdate: "Nov 01, 2026", debit: "0", credit: "0", runbal: "1000.00" },
			...lines,
			{ narration: "Closing Balance", voucherdate: "Nov 30, 2026", debit: "0", credit: "0", runbal: "6479.28" },
		]);
		expect(res.rows).toHaveLength(3);
		expect(res.meta.openingBalance).toBe("1000");
		expect(validateZerodhaLedgerBalances(res.rows, res.meta).ok).toBe(true);
	});

	it("lets the balance check catch a missing line", () => {
		const res = normaliseDhanLedger([lines[0], lines[2]] as typeof lines);
		expect(validateZerodhaLedgerBalances(res.rows, res.meta).ok).toBe(false);
	});

	it("classifies only money in and money out", () => {
		const res = normaliseDhanLedger(lines);
		expect(res.rows.map((r) => classifyDhanLedgerLine(r).classification)).toEqual([
			"external_deposit",
			null,
			"external_withdrawal",
		]);
		// A "payin" that takes money out is not a deposit.
		expect(
			classifyDhanLedgerLine({ ...(res.rows[0] as (typeof res.rows)[number]), debit: "5", credit: "0" })
				.classification,
		).toBeNull();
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
			{ row: 1, symbol: "INFY", isin: "INE009A01021", quantity: "15.000000", averagePrice: "1450.35", previousClose: null },
		]);
		expect(res.meta.asOf).toBe("2026-12-05");
		expect(dhanSymbols(json).get("1594")).toBe("INFY");
	});
});
