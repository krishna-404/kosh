import { db } from "@backend/db/db";
import { isinsOf } from "@backend/modules/instruments/services/isin.instruments.service";
import { NSE } from "@backend/modules/market-data/lib/bhavcopy.market";
import { fromDayFile } from "@backend/modules/market-data/services/exchange_prices.market.service";
import { fetchMarketFile } from "@backend/modules/market-data/services/fetcher.market";
import { savePayload } from "@backend/modules/market-data/services/store.market.service";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import {
	datesIn,
	type Filing,
} from "@connected-repo/corporate-actions/schemes";
import { z } from "zod";

// NSE's announcements for the two companies in a share swap read from
// someone's holdings (`swaps`: a merger the corporate-actions feed does not
// carry), for the weeks around the day the old share stopped trading. Kept as
// received; `mergers` reads them. A system job, bounded by the open swaps.

const SOURCE = "nse_announcements";
/** Days either side of the old share's last trade that a scheme's notices fall in. */
const WINDOW_DAYS = 45;
const ASK_AGAIN_MS = 86_400_000;

/** The old share's last trading day: `swaps` dates a swap the day after it. */
export const lastTradeOf = (exDate: string): string => addDays(exDate, -1);

const ddmmyyyy = (date: string): string => date.split("-").reverse().join("-");
const dayInIndia = (ms: number): string =>
	new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10);
const keyFor = (symbol: string, lastTrade: string) => `${symbol}@${lastTrade}`;

const filingRow = z.object({
	an_dt: z.string(),
	desc: z.string().nullish(),
	attchmntText: z.string().nullish(),
	sm_isin: z.string().nullish(),
});

/**
 * The symbol NSE lists a share under around that day — from NSE's own price
 * file, else Kosh's name for it — and every ISIN it has had.
 */
async function onNse(
	instrumentId: string,
	lastTrade: string,
): Promise<{ symbol: string; isins: string[] } | null> {
	const isins = await isinsOf(instrumentId);
	if (isins.length === 0) return null;
	const day = await fromDayFile(NSE, lastTrade, isins);
	const listed = day ? [...day.rows.values()][0]?.symbol : undefined;
	const symbol =
		listed ||
		(await db.instruments.where({ id: instrumentId }).get("symbolCanonical"));
	return symbol ? { symbol, isins } : null;
}

/** Fetch NSE's announcements around each swap still in review, for both companies. Returns how many were fetched. */
export async function fetchSwapFilings(
	today: string,
	problems: string[],
): Promise<number> {
	const swaps = await db.corporateActions
		.where({
			actionType: "merger",
			source: "evidence",
			state: "review",
			reviewedAt: null,
			counterpartInstrumentId: { not: null },
		})
		.select("instrumentId", "counterpartInstrumentId", "exDate");
	let fetched = 0;
	for (const swap of swaps) {
		const lastTrade = lastTradeOf(swap.exDate);
		const until = addDays(lastTrade, WINDOW_DAYS);
		for (const id of [swap.instrumentId, swap.counterpartInstrumentId]) {
			const listed = id ? await onNse(id, lastTrade) : null;
			if (!listed) continue;
			const key = keyFor(listed.symbol, lastTrade);
			const held = await db.providerPayloads
				.where({ source: SOURCE, key })
				.select("fetchedAt")
				.takeOptional();
			// Asked once the window had closed: nothing more can come. Otherwise once a day.
			if (
				held &&
				(dayInIndia(held.fetchedAt) > until ||
					Date.now() - held.fetchedAt < ASK_AGAIN_MS)
			)
				continue;
			const url = `https://www.nseindia.in/api/corporate-announcements?index=equities&symbol=${encodeURIComponent(listed.symbol)}&from_date=${ddmmyyyy(addDays(lastTrade, -WINDOW_DAYS))}&to_date=${ddmmyyyy(until < today ? until : today)}`;
			const file = await fetchMarketFile(url);
			if (file.status !== 200 || !isList(file.bytes)) {
				problems.push(
					`NSE answered ${file.status} for ${listed.symbol}'s announcements`,
				);
				return fetched;
			}
			await savePayload({
				source: SOURCE,
				key,
				url,
				status: "ok",
				bytes: file.bytes,
			});
			fetched++;
		}
	}
	return fetched;
}

const isList = (bytes: Buffer): boolean => {
	try {
		return Array.isArray(JSON.parse(bytes.toString("utf8")));
	} catch {
		return false;
	}
};

/** NSE's announcements for a share around its last trade, as kept: only those filed under one of its ISINs. */
export async function filingsAt(
	instrumentId: string,
	lastTrade: string,
): Promise<Filing[]> {
	const listed = await onNse(instrumentId, lastTrade);
	if (!listed) return [];
	const kept = await db.providerPayloads
		.where({ source: SOURCE, key: keyFor(listed.symbol, lastTrade) })
		.getOptional("content");
	if (!kept) return [];
	const rows = z
		.array(z.unknown())
		.safeParse(JSON.parse(Buffer.from(kept).toString("utf8")));
	if (!rows.success) return [];
	const isins = new Set(listed.isins);
	const filings: Filing[] = [];
	for (const raw of rows.data) {
		const row = filingRow.safeParse(raw);
		// A symbol is only a hint: the ISIN says whose filing it is.
		if (!row.success || !isins.has(row.data.sm_isin ?? "")) continue;
		const date = datesIn(row.data.an_dt)[0];
		if (date)
			filings.push({
				date,
				subject: row.data.desc ?? "",
				text: row.data.attchmntText ?? "",
			});
	}
	return filings;
}
