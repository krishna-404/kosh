import { db } from "@backend/db/db";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import {
	AMFI_NAV_ALL_URL,
	amfiSchemes,
	mfapiUrl,
	parseAmfiNavAll,
	parseMfapi,
} from "../lib/funds.market";
import { fetchMarketFile } from "./fetcher.market";
import type { SyncReport } from "./report.market";
import { insertBars, savePayload } from "./store.market.service";

// Funds (not listed on an exchange) and the benchmarks: NAV history per
// scheme, from AMFI's list and mfapi.

const AMFI_ALL = "amfi_nav_all";
const MFAPI = "mfapi";
const AMFI_MAX_AGE_MS = 7 * 86_400_000;
const minDate = (a: string | null, b: string | null) =>
	a && b ? (a < b ? a : b) : (a ?? b);
const maxDate = (a: string | null, b: string | null) =>
	a && b ? (a > b ? a : b) : (a ?? b);

/** AMFI's list of schemes by ISIN: kept for a week, fetched again after. Null when there is none. */
async function amfiList(
	problems: string[],
): Promise<Map<string, { code: string; name: string }> | null> {
	const cached = await db.providerPayloads
		.where({ source: AMFI_ALL, key: "latest" })
		.select("fetchedAt", "content")
		.takeOptional();
	let text = cached?.content
		? Buffer.from(cached.content).toString("utf8")
		: null;
	if (!text || Date.now() - (cached?.fetchedAt ?? 0) > AMFI_MAX_AGE_MS) {
		const file = await fetchMarketFile(AMFI_NAV_ALL_URL);
		if (file.status !== 200) {
			problems.push(`AMFI answered ${file.status}`);
			if (!text) return null;
		} else {
			text = file.bytes.toString("utf8");
			await savePayload({
				source: AMFI_ALL,
				key: "latest",
				url: AMFI_NAV_ALL_URL,
				status: "ok",
				bytes: file.bytes,
			});
		}
	}
	return parseAmfiNavAll(text);
}

/** Funds in AMFI's list whose name has every word typed, index funds first. */
export async function searchFunds(
	text: string,
	limit = 8,
): Promise<{ code: string; name: string }[]> {
	const words = text.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const list = await amfiList([]);
	if (!list) return [];
	const index = (name: string) =>
		/index|nifty|sensex|etf/i.test(name) ? 0 : 1;
	return amfiSchemes(list)
		.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
		.sort(
			(a, b) => index(a.name) - index(b.name) || a.name.localeCompare(b.name),
		)
		.slice(0, limit)
		.map(({ code, name }) => ({ code, name }));
}

/** Every scheme in AMFI's list whose name has each of `words`; null when the list cannot be had. */
export async function fundsNamed(
	words: readonly string[],
): Promise<{ code: string; name: string }[] | null> {
	const list = await amfiList([]);
	if (!list) return null;
	const lower = words.map((w) => w.toLowerCase());
	return amfiSchemes(list)
		.filter((s) => lower.every((w) => s.name.toLowerCase().includes(w)))
		.map(({ code, name }) => ({ code, name }));
}

/**
 * The instrument for an AMFI scheme, made if Kosh has none yet, and tracked
 * from `since` so the next market sync fetches its NAV history. Null when
 * AMFI's list has no such scheme.
 */
export async function fundInstrument(
	code: string,
	since: string,
): Promise<string | null> {
	const known = await db.instruments
		.where({ amfiCode: code })
		.select("id", "trackedSince")
		.takeOptional();
	let id = known?.id;
	if (!id) {
		const list = await amfiList([]);
		const scheme = list && amfiSchemes(list).find((s) => s.code === code);
		if (!scheme) return null;
		const byIsin = await db.instruments
			.where({ isin: scheme.isin })
			.select("id")
			.takeOptional();
		id =
			byIsin?.id ??
			(await db.instruments.get("id").create({
				kind: "mf",
				isin: scheme.isin,
				symbolCanonical: scheme.code,
				name: scheme.name,
				currency: "INR",
				amfiCode: scheme.code,
				priceSource: "amfi",
			}));
		if (byIsin)
			await db.instruments
				.where({ id })
				.update({ amfiCode: scheme.code, priceSource: "amfi" });
	}
	await trackSince(id, since);
	return id;
}

/** Prices wanted for this instrument from `since`, unless already from then or earlier. */
export async function trackSince(id: string, since: string): Promise<void> {
	await db.instruments
		.where({ id })
		.whereOneOf({ trackedSince: null }, { trackedSince: { gt: since } })
		.update({ trackedSince: since, pricedFrom: null, pricedThrough: null });
}

export async function resolveFunds(report: SyncReport): Promise<void> {
	// Fund ISINs (INF…) that NSE's files have been checked for and do not carry.
	const unknown = await db.instruments
		.where({
			trackedSince: { not: null },
			priceSource: null,
			isin: { startsWithSensitive: "INF" },
			pricedThrough: { not: null },
		})
		.select("id", "isin");
	if (unknown.length === 0) return;

	const schemes = await amfiList(report.problems);
	if (!schemes) return;
	for (const i of unknown) {
		const scheme = schemes.get(i.isin as string);
		if (!scheme) continue;
		await db.instruments.where({ id: i.id }).update({
			priceSource: "amfi",
			amfiCode: scheme.code,
			kind: "mf",
			name: scheme.name,
			pricedFrom: null,
			pricedThrough: null,
		});
	}
}

export async function syncNavs(
	today: string,
	report: SyncReport,
): Promise<void> {
	const funds = await db.instruments
		.where({
			trackedSince: { not: null },
			priceSource: "amfi",
			amfiCode: { not: null },
		})
		.select("id", "amfiCode", "trackedSince", "pricedFrom", "pricedThrough");
	for (const fund of funds) {
		const code = fund.amfiCode as string;
		const since = fund.trackedSince as string;
		// The whole history the first time (or when it must reach further back);
		// after that, only the days since the last one held.
		const backfill =
			fund.pricedThrough === null || since < (fund.pricedFrom ?? since);
		if (!backfill && (fund.pricedThrough as string) >= today) continue;
		const url = backfill
			? mfapiUrl(code)
			: mfapiUrl(code, addDays(fund.pricedThrough as string, 1), today);
		try {
			const file = await fetchMarketFile(url);
			if (file.status !== 200) {
				report.problems.push(
					`mfapi answered ${file.status} for scheme ${code}`,
				);
				continue;
			}
			const points = parseMfapi(file.bytes.toString("utf8"));
			if (backfill)
				await savePayload({
					source: MFAPI,
					key: code,
					url,
					status: "ok",
					bytes: file.bytes,
				});
			report.barsWritten += await insertBars(
				points
					.filter((p) => p.date >= addDays(since, -10))
					.map((p) => ({
						instrumentId: fund.id,
						barDate: p.date,
						close: p.nav,
						source: "amfi",
					})),
			);
			const last = points[points.length - 1]?.date ?? null;
			await db.instruments.where({ id: fund.id }).update({
				// After a full pull, everything from `since` on is covered — even when
				// the scheme itself only began later (there is nothing earlier to get).
				pricedFrom: backfill
					? minDate(since, points[0]?.date ?? since)
					: fund.pricedFrom,
				pricedThrough: maxDate(fund.pricedThrough, last),
			});
		} catch (error) {
			report.problems.push(
				`Could not reach mfapi for scheme ${code}: ${error instanceof Error ? error.message : error}`,
			);
		}
	}
}
