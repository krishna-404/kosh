import { parseCsv } from "@connected-repo/broker-parsers/csv";
import { gunzipSync, gzipSync, unzipSync } from "fflate";

/**
 * The exchanges' daily price files ("bhavcopies"): one file per trading day
 * with every listed security's close. The stable, bulk way to get prices —
 * one request a day instead of one per share.
 *
 * NSE: a zip, in the old layout (to early July 2024) or the UDiFF layout
 * since. BSE: a zip in its old layout (`EQ_ISINCODE_DDMMYY`), and from
 * 2024 a plain CSV in the same UDiFF layout as NSE's. Every layout carries
 * the ISIN, which is how Kosh matches a row to a holding.
 */
interface BhavRow {
	isin: string;
	/** The exchange's symbol; empty where the layout has none (BSE's old one). */
	symbol: string;
	series: string;
	/** Decimal string, as published. */
	close: string;
	name: string | null;
}

/** An exchange whose daily files Kosh reads, and how to read what it answers. */
export interface ExchangeFiles {
	/** `price_bars.source` and `instruments.priceSource`. */
	exchange: "nse" | "bse";
	/** `provider_payloads.source`. */
	payloadSource: string;
	/** For a status line: "NSE". */
	name: string;
	/** Where a day's file may be, most likely first. `date` is YYYY-MM-DD. */
	urls(date: string): string[];
	/** What an answer means: the day's file, nothing published that day, or a refusal. */
	read(status: number, bytes: Uint8Array): "file" | "none" | "refused";
	/**
	 * How Kosh introduces itself. BSE serves its files to a client that says
	 * plainly what it is; NSE's archive turns away anything that does not
	 * look like a browser.
	 */
	agent: "browser" | "kosh";
}

const MONTHS = [
	"JAN",
	"FEB",
	"MAR",
	"APR",
	"MAY",
	"JUN",
	"JUL",
	"AUG",
	"SEP",
	"OCT",
	"NOV",
	"DEC",
];
const parts = (date: string) => {
	const [yyyy = "", mm = "", dd = ""] = date.split("-");
	return { yyyy, mm, dd };
};

/** The first trading day NSE published in the UDiFF layout. */
const NSE_UDIFF_FROM = "2024-07-08";
const NSE_ARCHIVE = "https://nsearchives.nseindia.com/content";

export const NSE: ExchangeFiles = {
	exchange: "nse",
	payloadSource: "nse_bhavcopy",
	name: "NSE",
	urls(date) {
		const { yyyy, mm, dd } = parts(date);
		const udiff = `${NSE_ARCHIVE}/cm/BhavCopy_NSE_CM_0_0_0_${yyyy}${mm}${dd}_F_0000.csv.zip`;
		const month = MONTHS[Number(mm) - 1];
		const old = `${NSE_ARCHIVE}/historical/EQUITIES/${yyyy}/${month}/cm${dd}${month}${yyyy}bhav.csv.zip`;
		// Around the changeover either may be the one that exists.
		return date >= NSE_UDIFF_FROM ? [udiff, old] : [old, udiff];
	},
	read: (status, bytes) =>
		status === 200 && bytes.length > 100
			? "file"
			: status === 404
				? "none"
				: "refused",
	agent: "browser",
};

/** The first trading day BSE published in the UDiFF layout (both were published for a while). */
const BSE_UDIFF_FROM = "2024-01-01";
const BSE_FILES = "https://www.bseindia.com/download/BhavCopy/Equity";

export const BSE: ExchangeFiles = {
	exchange: "bse",
	payloadSource: "bse_bhavcopy",
	name: "BSE",
	urls(date) {
		const { yyyy, mm, dd } = parts(date);
		const udiff = `${BSE_FILES}/BhavCopy_BSE_CM_0_0_0_${yyyy}${mm}${dd}_F_0000.CSV`;
		const old = `${BSE_FILES}/EQ_ISINCODE_${dd}${mm}${yyyy.slice(2)}.zip`;
		return date >= BSE_UDIFF_FROM ? [udiff, old] : [old, udiff];
	},
	// For a day with no file BSE sends its home page, with a 200.
	read: (status, bytes) =>
		status === 200
			? isPriceFile(bytes)
				? "file"
				: "none"
			: status === 404
				? "none"
				: "refused",
	agent: "kosh",
};

const isZip = (bytes: Uint8Array) =>
	bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
const isGzip = (bytes: Uint8Array) =>
	bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

/**
 * How a day's file is kept: a zip as it came; a plain CSV (BSE's, 850 KB a
 * day) gzipped, which loses nothing and keeps about a third of the size.
 */
export const forKeeping = (bytes: Uint8Array): Buffer =>
	Buffer.from(isZip(bytes) || isGzip(bytes) ? bytes : gzipSync(bytes));

/** A zip, or a CSV whose first line names an ISIN column — not a web page. */
export function isPriceFile(bytes: Uint8Array): boolean {
	if (isZip(bytes)) return true;
	const head = Buffer.from(bytes.subarray(0, 2000)).toString("utf8");
	const firstLine = head.split(/\r?\n/, 1)[0] ?? "";
	return /(^|,)\s*ISIN(_CODE)?\s*(,|$)/i.test(firstLine);
}

/** When a security is listed under several series on one day, which row to trust. */
const SERIES_RANK: Record<string, number> = {
	EQ: 0,
	BE: 1,
	BZ: 2,
	SM: 3,
	ST: 4,
};
const rank = (series: string) => SERIES_RANK[series] ?? 9;

/**
 * A day's file (a zip holding one CSV, the CSV gzipped as kept, or the CSV
 * itself) → one row per ISIN. Throws if it is not a price file.
 */
export function parseBhavcopy(bytes: Uint8Array): BhavRow[] {
	let text: string;
	if (isGzip(bytes)) text = Buffer.from(gunzipSync(bytes)).toString("utf8");
	else if (isZip(bytes)) {
		const files = unzipSync(bytes);
		const name = Object.keys(files).find((n) =>
			n.toLowerCase().endsWith(".csv"),
		);
		if (!name) throw new Error("Price file zip holds no CSV");
		text = Buffer.from(files[name] as Uint8Array).toString("utf8");
	} else text = Buffer.from(bytes).toString("utf8");
	const csv = parseCsv(text);
	const header = csv.header.map((h) => h.trim().toUpperCase());
	const at = (...names: string[]) => {
		for (const n of names) {
			const i = header.indexOf(n);
			if (i !== -1) return i;
		}
		return -1;
	};
	const col = {
		isin: at("ISIN", "ISIN_CODE"),
		symbol: at("TCKRSYMB", "SYMBOL"),
		series: at("SCTYSRS", "SERIES", "SC_GROUP"),
		close: at("CLSPRIC", "CLOSE"),
		name: at("FININSTRMNM"),
	};
	if (col.isin === -1 || col.close === -1)
		throw new Error(
			`Not a price file: columns are ${header.slice(0, 8).join(", ")}…`,
		);
	const cell = (record: string[], i: number) =>
		i === -1 ? "" : (record[i] ?? "").trim();

	const best = new Map<string, BhavRow>();
	for (const record of csv.records) {
		const isin = cell(record, col.isin);
		const close = cell(record, col.close);
		if (!isin || !/^\d+(\.\d+)?$/.test(close) || Number(close) <= 0) continue;
		const row: BhavRow = {
			isin,
			symbol: cell(record, col.symbol),
			series: cell(record, col.series),
			close,
			name: cell(record, col.name) || null,
		};
		const have = best.get(isin);
		if (!have || rank(row.series) < rank(have.series)) best.set(isin, row);
	}
	return [...best.values()];
}

/** Words the exchange writes in capitals that are not acronyms are set in ordinary case; these stay as they are. */
const KEEP_UPPER = new Set([
	"ICICI",
	"ITC",
	"SBI",
	"LIC",
	"IDFC",
	"IDBI",
	"HCL",
	"ONGC",
	"GAIL",
	"SAIL",
	"UPL",
	"DLF",
	"IRCTC",
	"ETF",
	"NIFTY",
	"UTI",
	"AU",
	"IIFL",
	"REC",
	"PFC",
	"NHPC",
	"IOB",
	"UCO",
	"AIA",
	"IT",
	"II",
	"III",
	"IV",
]);
const SMALL = new Set(["of", "and", "the", "for", "in"]);

/**
 * The exchange's name for a company ("BHARTI AIRTEL LIMITED") as a person
 * would write it ("Bharti Airtel Ltd"). Acronyms it can recognise — a word
 * with no vowel, or one on the short list above — keep their capitals.
 */
export function companyName(raw: string): string {
	return raw
		.trim()
		.split(/\s+/)
		.map((word, index) => {
			const bare = word.replace(/[^A-Za-z]/g, "").toUpperCase();
			if (bare === "LIMITED" || bare === "LTD") return "Ltd";
			if (
				KEEP_UPPER.has(bare) ||
				(bare.length >= 2 && bare.length <= 5 && !/[AEIOUY]/.test(bare))
			)
				return word.toUpperCase();
			const lower = word.toLowerCase();
			if (index > 0 && SMALL.has(lower)) return lower;
			return lower.replace(
				/(^|[-&(/.])([a-z])/g,
				(_match, lead: string, letter: string) => lead + letter.toUpperCase(),
			);
		})
		.join(" ");
}
