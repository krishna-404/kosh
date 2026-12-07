import { dec6, dec6ToString } from "../decimal6.js";
import type {
	HoldingRow,
	HoldingsMeta,
	LedgerLine,
	LedgerMeta,
	ShareCreditRow,
	TradebookMeta,
	TradeRow,
} from "../rows.js";
import { isValidDate, isValidIsin, type ParseResult, type RowError } from "../types.js";

/**
 * Dhan's API answers (DhanHQ v2, docs.dhanhq.co) → the same normalised rows
 * the statement parsers produce, so a sync goes through exactly the same
 * checks, duplicate detection and apply as an uploaded file.
 *
 * PURE: JSON in, rows + row errors out. The API sends numbers as JSON
 * numbers (trades, holdings) or strings (ledger); both are turned into
 * decimal strings here and never used as floats afterwards.
 *
 *   GET /v2/holdings                                → normaliseDhanHoldings
 *   GET /v2/trades/{from}/{to}/{page}               → normaliseDhanTrades
 *   GET /v2/ledger?from-date=…&to-date=…            → normaliseDhanLedger
 */

/** One fill from GET /v2/trades/{from-date}/{to-date}/{page}. Fields the docs mark optional are optional. */
export interface DhanTradeJson {
	orderId?: string;
	exchangeOrderId?: string;
	exchangeTradeId?: string;
	transactionType?: string;
	exchangeSegment?: string;
	productType?: string;
	customSymbol?: string;
	securityId?: string;
	tradedQuantity?: number | string;
	tradedPrice?: number | string;
	isin?: string;
	instrument?: string;
	sebiTax?: number | string;
	stt?: number | string;
	brokerageCharges?: number | string;
	serviceTax?: number | string;
	exchangeTransactionCharges?: number | string;
	stampDuty?: number | string;
	exchangeTime?: string;
	createTime?: string;
	updateTime?: string;
}

/** One line from GET /v2/ledger. */
export interface DhanLedgerJson {
	narration?: string;
	voucherdate?: string;
	exchange?: string;
	voucherdesc?: string;
	vouchernumber?: string;
	debit?: string | number;
	credit?: string | number;
	runbal?: string | number;
}

/** One holding from GET /v2/holdings. */
export interface DhanHoldingJson {
	exchange?: string;
	tradingSymbol?: string;
	securityId?: string;
	isin?: string;
	totalQty?: number | string;
	dpQty?: number | string;
	t1Qty?: number | string;
	mtf_t1_qty?: number | string;
	mtf_qty?: number | string;
	availableQty?: number | string;
	collateralQty?: number | string;
	avgCostPrice?: number | string;
	lastTradedPrice?: number | string;
}

/** Dhan's trade, with the charges it reports on it (kept beside the row, not booked: the ledger carries them). */
export interface DhanTrade extends TradeRow {
	securityId: string | null;
	productType: string | null;
	/** Sum of the charges Dhan lists on the fill, as a decimal string. */
	charges: string;
}

export interface DhanTradesMeta extends TradebookMeta {
	/** Fills Kosh does not track (futures and options, currency, commodities), by segment. */
	skipped: Record<string, number>;
	/** Shares credited without a trade (counted in `skipped.SHARE_CREDIT` too). */
	credits: ShareCreditRow[];
}

/** Segments Kosh tracks: shares, ETFs and funds on the cash market. */
const EQUITY_SEGMENTS: Record<string, "NSE" | "BSE"> = { NSE_EQ: "NSE", BSE_EQ: "BSE" };

/**
 * A JSON number or numeric string → decimal string with at most 6 places.
 * Returns null for anything that is not a finite number.
 */
export function dhanNumber(value: unknown): string | null {
	if (typeof value === "number") {
		if (!Number.isFinite(value)) return null;
		return trim(value.toFixed(6));
	}
	if (typeof value === "string") {
		const s = value.replace(/,/g, "").trim();
		if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
		const [int = "", frac = ""] = s.split(".");
		// More than 6 places only ever happens through float noise; round it away.
		return frac.length > 6 ? trim(Number(s).toFixed(6)) : trim(frac ? `${int}.${frac}` : int);
	}
	return null;
}

function trim(s: string): string {
	if (!s.includes(".")) return s === "-0" ? "0" : s;
	const out = s.replace(/0+$/, "").replace(/\.$/, "");
	return out === "-0" ? "0" : out;
}

const MONTHS: Record<string, string> = {
	jan: "01",
	feb: "02",
	mar: "03",
	apr: "04",
	may: "05",
	jun: "06",
	jul: "07",
	aug: "08",
	sep: "09",
	oct: "10",
	nov: "11",
	dec: "12",
};

/**
 * A date as Dhan writes it → YYYY-MM-DD. The ledger says "Nov 03, 2026";
 * trades say "2026-11-13 09:15:03". DD-MM-YYYY and DD/MM/YYYY are also taken.
 */
export function dhanDate(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const s = value.trim();
	let out: string | null = null;
	let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(s);
	if (m) out = `${m[1]}-${m[2]}-${m[3]}`;
	m = out ? null : /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
	if (m) {
		const month = MONTHS[(m[1] ?? "").toLowerCase()];
		if (month) out = `${m[3]}-${month}-${(m[2] ?? "").padStart(2, "0")}`;
	}
	m = out ? null : /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
	if (m) out = `${m[3]}-${(m[2] ?? "").padStart(2, "0")}-${(m[1] ?? "").padStart(2, "0")}`;
	return out && isValidDate(out) ? out : null;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// ─── Trades ─────────────────────────────────────────────────────────────

/**
 * Dhan's trade history → tradebook rows. Only cash-market rows (NSE_EQ,
 * BSE_EQ — shares and ETFs) are kept; the rest (futures and options,
 * commodities) are counted in `meta.skipped`. Intraday fills are kept: a buy
 * and a sell on one day cancel out in holdings, and their cash is in the
 * ledger either way.
 *
 * What a real account's history showed (December 2026), beyond the docs:
 * - Older rows are single fills with an exchange trade number; newer ones
 *   are one row per ORDER at its average price, with `exchangeTradeId` "0".
 *   A row is therefore known by its trade number when it has one, else by
 *   its order number — both stay the same whatever dates are asked for.
 * - Shares that arrived without a trade (bonus, split, IPO allotment,
 *   transfer in) come as a BUY at price 0 with `orderId` "0", at midnight.
 *   They are not purchases: they are counted in `meta.skipped.SHARE_CREDIT`
 *   and left to corporate actions and the holdings check.
 *
 * `symbols` maps Dhan's securityId to its trading symbol (from holdings):
 * the trade history only carries a display name (`customSymbol`).
 */
export function normaliseDhanTrades(
	json: readonly DhanTradeJson[],
	symbols: ReadonlyMap<string, string> = new Map(),
): ParseResult<DhanTrade, DhanTradesMeta> {
	const rows: DhanTrade[] = [];
	const errors: RowError[] = [];
	const skipped: Record<string, number> = {};
	const credits: ShareCreditRow[] = [];
	let from: string | null = null;
	let to: string | null = null;

	for (const [i, t] of json.entries()) {
		const row = i + 1;
		const fail = (code: RowError["code"], message: string) => errors.push({ row, code, message });
		const segment = text(t.exchangeSegment);
		const exchange = EQUITY_SEGMENTS[segment];
		if (!exchange) {
			const key = segment || "unknown";
			skipped[key] = (skipped[key] ?? 0) + 1;
			continue;
		}
		const tradeId = text(t.exchangeTradeId).replace(/^0+$/, "");
		const orderId = text(t.orderId).replace(/^0+$/, "");
		const price0 = dhanNumber(t.tradedPrice);
		if (price0 !== null && dec6(price0) === 0n) {
			// Shares that LEFT without a trade (a merger's old shares, shares cancelled) are
			// not a credit: read as one, they would look like a bonus on the share.
			if (text(t.transactionType).toUpperCase() === "SELL") {
				skipped.SHARE_DEBIT = (skipped.SHARE_DEBIT ?? 0) + 1;
				continue;
			}
			skipped.SHARE_CREDIT = (skipped.SHARE_CREDIT ?? 0) + 1;
			const date = dhanDate(text(t.exchangeTime) || text(t.updateTime) || text(t.createTime));
			const quantity = dhanNumber(t.tradedQuantity);
			const isin = text(t.isin).toUpperCase();
			const sid = text(t.securityId).replace(/^0+$/, "");
			if (date && quantity !== null && dec6(quantity) > 0n)
				credits.push({
					isin: isin && isValidIsin(isin) ? isin : null,
					symbol: text(t.customSymbol) || isin || "?",
					date,
					exchange,
					quantity,
					brokerRef: `${segment}:credit:${isin || sid || "?"}:${date}:${quantity}`,
					brokerSecurityId: sid ? `dhan:${segment}:${sid}` : null,
				});
			continue;
		}
		if (!tradeId && !orderId) {
			fail("missing_field", "A trade has neither a trade number nor an order number");
			continue;
		}
		const side = text(t.transactionType).toUpperCase();
		if (side !== "BUY" && side !== "SELL") {
			fail("bad_enum", `Unknown side: ${side || "(blank)"}`);
			continue;
		}
		const stamp = text(t.exchangeTime) || text(t.updateTime) || text(t.createTime);
		const tradeDate = dhanDate(stamp);
		if (!tradeDate) {
			fail("bad_date", `Unreadable trade time: ${stamp || "(blank)"}`);
			continue;
		}
		const quantity = dhanNumber(t.tradedQuantity);
		if (quantity === null || dec6(quantity) <= 0n) {
			fail("bad_number", `Invalid quantity: ${String(t.tradedQuantity)}`);
			continue;
		}
		const price = dhanNumber(t.tradedPrice);
		if (price === null || dec6(price) <= 0n) {
			fail("bad_number", `Invalid price: ${String(t.tradedPrice)}`);
			continue;
		}
		const isin = text(t.isin).toUpperCase();
		if (isin && !isValidIsin(isin)) {
			fail("bad_isin", `Invalid ISIN: ${isin}`);
			continue;
		}

		let charges = 0n;
		for (const value of [
			t.brokerageCharges,
			t.stt,
			t.exchangeTransactionCharges,
			t.serviceTax,
			t.sebiTax,
			t.stampDuty,
		]) {
			const n = dhanNumber(value ?? 0);
			if (n !== null) charges += dec6(n);
		}

		const securityId = text(t.securityId) || null;
		const time = /^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2}:\d{2})/.exec(stamp)?.[1];
		rows.push({
			symbol: (securityId && symbols.get(securityId)) || text(t.customSymbol) || isin || securityId || "?",
			isin: isin || null,
			tradeDate,
			exchange,
			segment: "EQ",
			series: "",
			side: side === "BUY" ? "buy" : "sell",
			auction: false,
			quantity,
			price,
			// Exchange trade numbers are per exchange; the segment keeps NSE's and BSE's apart.
			brokerTradeId: tradeId ? `${segment}:${tradeId}` : `${segment}:order:${orderId}`,
			brokerOrderId: orderId || text(t.exchangeOrderId),
			executedAt: time ? `${tradeDate}T${time}` : null,
			brokerSecurityId: securityId ? `dhan:${segment}:${securityId}` : null,
			securityId,
			productType: text(t.productType) || null,
			charges: trim(dec6ToString(charges)),
		});
		if (!from || tradeDate < from) from = tradeDate;
		if (!to || tradeDate > to) to = tradeDate;
	}

	return {
		rows,
		errors,
		meta: {
			tradeDateSpan: from && to ? { from, to } : null,
			segments: [...new Set(rows.map((r) => `${r.exchange}_EQ`))],
			skipped,
			credits,
		},
	};
}

// ─── Ledger ─────────────────────────────────────────────────────────────

const OPENING = /^opening\s+balance/i;
const CLOSING = /^closing\s+balance/i;
const isMarker = (re: RegExp, l: DhanLedgerJson) => re.test(text(l.narration)) || re.test(text(l.voucherdesc));

interface Line {
	row: number;
	date: string;
	narration: string;
	voucher: string;
	exchange: string;
	debit: string;
	credit: string;
	balance: string;
}

/** Does each line's running balance follow from the one before? */
function chains(lines: readonly Line[]): boolean {
	for (let i = 1; i < lines.length; i++) {
		const prev = lines[i - 1] as Line;
		const line = lines[i] as Line;
		if (dec6(prev.balance) - dec6(line.debit) + dec6(line.credit) !== dec6(line.balance)) return false;
	}
	return true;
}

/**
 * Dhan's ledger → ledger lines, oldest first. The existing balance check then
 * replays every line against Dhan's own running balance, exactly as it does
 * for a downloaded ledger: a gap or a reordering stops the sync instead of
 * skewing the returns.
 *
 * What a real account's ledger showed (December 2026), beyond the docs:
 * - Lines come newest first, then an "OPENING BALANCE" and a "CLOSING
 *   BALANCE" line whose amount is in `credit` (runbal is "0"), sometimes
 *   with float noise ("49457.23000000001"). Before the account opened the
 *   opening line is dated 1970 with 0.
 * - `narration` is a short kind ("Funds Deposited", "Trades Executed",
 *   "Monthly Settlement", "DP Transaction Charges") and `voucherdesc` the
 *   sentence ("Money added to your Trading Account") — the docs' example has
 *   them the other way round. Whichever is shorter is taken as the kind
 *   (`voucherType`, which the classifier reads), the longer as the words.
 *
 * Both orders are tried, and the one whose running balance holds is used.
 */
export function normaliseDhanLedger(
	json: readonly DhanLedgerJson[],
): ParseResult<LedgerLine, LedgerMeta> {
	const errors: RowError[] = [];
	let lines: Line[] = [];
	let stated: { opening: string | null; closing: string | null } = { opening: null, closing: null };

	for (const [i, l] of json.entries()) {
		const row = i + 1;
		const fail = (code: RowError["code"], message: string) => errors.push({ row, code, message });
		const a = text(l.narration);
		const b = text(l.voucherdesc);
		const [voucher, narration] = a.length <= b.length ? [a, b || a] : [b, a];
		const balance = dhanNumber(l.runbal);
		const opening = isMarker(OPENING, l);
		if (opening || isMarker(CLOSING, l)) {
			// The amount is in credit (less debit); runbal is 0 on these lines.
			const credit = dhanNumber(l.credit ?? "0");
			const debit = dhanNumber(l.debit ?? "0");
			const amount =
				credit !== null && debit !== null && (dec6(credit) !== 0n || dec6(debit) !== 0n)
					? trim(dec6ToString(dec6(credit) - dec6(debit)))
					: balance;
			if (amount !== null) stated = { ...stated, [opening ? "opening" : "closing"]: amount };
			continue;
		}
		const date = dhanDate(l.voucherdate);
		if (!date) {
			fail("bad_date", `Unreadable date: ${text(l.voucherdate) || "(blank)"}`);
			continue;
		}
		const debit = dhanNumber(l.debit ?? "0");
		const credit = dhanNumber(l.credit ?? "0");
		if (debit === null || credit === null) {
			fail("bad_number", `Unreadable amount on "${narration.slice(0, 60)}"`);
			continue;
		}
		if (balance === null) {
			fail("bad_number", `Unreadable balance on "${narration.slice(0, 60)}"`);
			continue;
		}
		lines.push({
			row,
			date,
			narration,
			voucher,
			exchange: text(l.exchange),
			debit,
			credit,
			balance,
		});
	}

	if (lines.length > 1 && !chains(lines)) {
		const reversed = [...lines].reverse();
		if (chains(reversed)) lines = reversed;
	} else if (lines.length > 1 && (lines[0] as Line).date > (lines[lines.length - 1] as Line).date) {
		// Every line moved nothing (or the order is ambiguous): fall back to dates.
		lines = [...lines].reverse();
	}

	const first = lines[0];
	const last = lines[lines.length - 1];
	const opening =
		stated.opening ??
		(first ? dec6ToString(dec6(first.balance) + dec6(first.debit) - dec6(first.credit)) : null);

	const rows: LedgerLine[] = lines.map((l, i) => ({
		row: i + 1,
		particulars: l.narration,
		postingDate: l.date,
		costCenter: l.exchange,
		voucherType: l.voucher,
		debit: l.debit,
		credit: l.credit,
		netBalance: l.balance,
	}));
	const dates = rows.map((r) => r.postingDate).sort();

	return {
		rows,
		errors,
		meta: {
			openingBalance: opening,
			closingBalance: stated.closing ?? last?.balance ?? null,
			postingDateSpan:
				dates.length > 0 ? { from: dates[0] as string, to: dates[dates.length - 1] as string } : null,
			voucherTypes: [...new Set(rows.map((r) => r.voucherType))],
		},
	};
}

// ─── Holdings ───────────────────────────────────────────────────────────

/**
 * Dhan's holdings → holdings rows. Quantity is everything the account owns:
 * delivered + T1 (`totalQty`) plus shares bought on margin (MTF), which Dhan
 * reports separately. Pledged shares are part of `totalQty`.
 */
export function normaliseDhanHoldings(
	json: readonly DhanHoldingJson[],
	asOf: string,
): ParseResult<HoldingRow, HoldingsMeta> {
	const rows: HoldingRow[] = [];
	const errors: RowError[] = [];
	for (const [i, h] of json.entries()) {
		const row = i + 1;
		const fail = (code: RowError["code"], message: string) => errors.push({ row, code, message });
		const symbol = text(h.tradingSymbol);
		const isin = text(h.isin).toUpperCase();
		if (isin && !isValidIsin(isin)) {
			fail("bad_isin", `Invalid ISIN: ${isin}`);
			continue;
		}
		let quantity = 0n;
		for (const value of [h.totalQty, h.mtf_qty, h.mtf_t1_qty]) {
			if (value === undefined || value === null) continue;
			const n = dhanNumber(value);
			if (n === null) {
				fail("bad_number", `Invalid quantity for ${symbol || isin}`);
				continue;
			}
			quantity += dec6(n);
		}
		if (quantity === 0n) continue;
		const avg = h.avgCostPrice === undefined ? null : dhanNumber(h.avgCostPrice);
		rows.push({
			row,
			symbol: symbol || isin,
			isin: isin || null,
			quantity: dec6ToString(quantity),
			averagePrice: avg,
			previousClose: null,
			sector: null,
		});
	}
	return { rows, errors, meta: { asOf } };
}

/** securityId → trading symbol, from the holdings answer. */
export function dhanSymbols(json: readonly DhanHoldingJson[]): Map<string, string> {
	const out = new Map<string, string>();
	for (const h of json) {
		const id = text(h.securityId);
		const symbol = text(h.tradingSymbol);
		if (id && symbol) out.set(id, symbol);
	}
	return out;
}
