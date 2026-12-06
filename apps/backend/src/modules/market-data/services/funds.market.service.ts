import { db } from "@backend/db/db";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import {
	AMFI_NAV_ALL_URL,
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
			report.problems.push(`AMFI answered ${file.status}`);
			if (!text) return;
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
	const schemes = parseAmfiNavAll(text);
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
