import { describe, expect, it } from "vitest";
import { parseDhanScrips } from "./scrips.js";

// Synthetic rows in the file's own layout.
const HEADER =
	"EXCH_ID,SEGMENT,SECURITY_ID,ISIN,INSTRUMENT,UNDERLYING_SECURITY_ID,UNDERLYING_SYMBOL,SYMBOL_NAME,DISPLAY_NAME,INSTRUMENT_TYPE,SERIES,LOT_SIZE";

describe("Dhan's list of securities", () => {
	it("keeps listed shares and ETFs on both exchanges, with their names", () => {
		const text = [
			HEADER,
			"BSE,C,1026077,NA,FUTCUR,600,USDINR,USDINR,USDINR AUG FUT,FUTCUR,NA,1.0",
			"BSE,E,500001,INE000A01011,EQUITY,,ACME,Acme Industries Limited,Acme Industries,ES,B,1.0",
			"NSE,E,11111,INE000A01011,EQUITY,,ACME,ACME INDUSTRIES LIMITED,Acme Industries,ES,EQ,1.0",
			'NSE,E,22222,INE000B01011,EQUITY,,GOLDX,"Gold, Exchange Traded",Gold ETF,ETF,EQ,1.0',
			"NSE,E,33333,INE000C07011,EQUITY,,ACMEBOND,Acme 8% Bond,Acme Bond,DBT,SG,1.0",
			"",
		].join("\n");
		expect(parseDhanScrips(text)).toEqual([
			{ isin: "INE000A01011", exchange: "BSE", securityId: "500001", symbol: "ACME", name: "Acme Industries Limited", kind: "equity" },
			{ isin: "INE000A01011", exchange: "NSE", securityId: "11111", symbol: "ACME", name: "ACME INDUSTRIES LIMITED", kind: "equity" },
			{ isin: "INE000B01011", exchange: "NSE", securityId: "22222", symbol: "GOLDX", name: "Gold, Exchange Traded", kind: "etf" },
		]);
	});

	it("reads nothing from a file it does not recognise", () => {
		expect(parseDhanScrips("A,B\n1,2\n")).toEqual([]);
	});
});
