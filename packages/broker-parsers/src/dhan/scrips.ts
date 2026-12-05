// Dhan's public list of every security it carries (`api-scrip-master-detailed.csv`,
// ~37 MB): the ISIN, Dhan's number on each exchange, the symbol and the
// company's name. Kosh keeps only listed shares and ETFs — enough to name a
// share listed only on BSE, and to know a company nobody holds yet. Pure.

import { parseCsv } from "../csv.js";

export const DHAN_SCRIP_MASTER_URL = "https://images.dhan.co/api-data/api-scrip-master-detailed.csv";

export interface Scrip {
	isin: string;
	exchange: "NSE" | "BSE";
	/** Dhan's number for it on that exchange (as its trades name it: `dhan:NSE_EQ:16675`). */
	securityId: string;
	symbol: string;
	name: string;
	kind: "equity" | "etf";
}

const KINDS: Record<string, Scrip["kind"]> = { ES: "equity", ETF: "etf" };
const ISIN = /^IN[A-Z0-9]{9}\d$/;

/** The shares and ETFs in the file. Lines are filtered before they are parsed: the file is large. */
export function parseDhanScrips(text: string): Scrip[] {
	const newline = text.indexOf("\n");
	if (newline < 0) return [];
	const header = (parseCsv(text.slice(0, newline)).header ?? []).map((h) => h.trim());
	const at = (name: string) => header.indexOf(name);
	const cols = {
		exchange: at("EXCH_ID"),
		segment: at("SEGMENT"),
		sid: at("SECURITY_ID"),
		isin: at("ISIN"),
		instrument: at("INSTRUMENT"),
		symbol: at("UNDERLYING_SYMBOL"),
		name: at("SYMBOL_NAME"),
		display: at("DISPLAY_NAME"),
		type: at("INSTRUMENT_TYPE"),
	};
	if (Object.values(cols).some((i) => i < 0)) return [];

	const out: Scrip[] = [];
	let start = newline + 1;
	while (start < text.length) {
		let end = text.indexOf("\n", start);
		if (end < 0) end = text.length;
		const line = text.slice(start, end);
		start = end + 1;
		if (!line.includes(",E,") || !line.includes(",EQUITY,")) continue;
		const cells = parseCsv(line).header.map((c) => c.trim());
		const exchange = cells[cols.exchange];
		const kind = KINDS[cells[cols.type] ?? ""];
		const isin = (cells[cols.isin] ?? "").toUpperCase();
		if ((exchange !== "NSE" && exchange !== "BSE") || cells[cols.segment] !== "E" || !kind || !ISIN.test(isin)) continue;
		const symbol = cells[cols.symbol] || "";
		const name = cells[cols.name] || cells[cols.display] || symbol;
		if (!symbol) continue;
		out.push({ isin, exchange, securityId: cells[cols.sid] ?? "", symbol, name, kind });
	}
	return out;
}
