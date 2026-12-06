import { db } from "@backend/db/db";
import {
	adoptIsin,
	shareLineOf,
} from "@backend/modules/instruments/services/isin.instruments.service";
import {
	addDays,
	isWeekday,
} from "@backend/modules/metrics/services/dates.metrics";
import {
	companyName,
	type ExchangeFiles,
	forKeeping,
	parseBhavcopy,
} from "../lib/bhavcopy.market";
import { fetchMarketFile } from "./fetcher.market";
import type { SyncReport } from "./report.market";
import { type Bar, insertBars, savePayload } from "./store.market.service";

// Closes from an exchange's daily files (NSE's, or BSE's for shares NSE does
// not list): fetch each trading day not held yet and keep it as received,
// then read the closes of the shares that exchange prices.

const FETCH_AT_ONCE = 4;
/** No exchange is shut for this many weekdays running: an answer like that is a refusal. */
const MOST_DAYS_SHUT = 4;

/**
 * The shares an exchange's files price: tracked, with an ISIN, and that
 * exchange chosen. NSE also takes the ones not placed yet: it is tried first.
 */
export const pricedBy = (exchange: ExchangeFiles) =>
	exchange.exchange === "nse"
		? db.instruments
				.where({ trackedSince: { not: null }, isin: { not: null } })
				.whereOneOf({ priceSource: null }, { priceSource: "nse" })
		: db.instruments.where({
				trackedSince: { not: null },
				isin: { not: null },
				priceSource: exchange.exchange,
			});

/**
 * Shares NSE's files never carried, once all of them have been read: BSE's
 * files price them from now on. Funds (INF…) are left to AMFI.
 */
export async function moveUnlistedToBse(): Promise<number> {
	return db.instruments
		.where({
			trackedSince: { not: null },
			isin: { not: null },
			priceSource: null,
			pricedThrough: { not: null },
		})
		.whereNot({ isin: { startsWithSensitive: "INF" } })
		.update({ priceSource: "bse", pricedFrom: null, pricedThrough: null });
}

// ── Fetch the days that are not held yet ────────────────────────────────

export async function fetchExchangeDays(
	exchange: ExchangeFiles,
	from: string,
	today: string,
	maxDays: number,
	report: SyncReport,
): Promise<void> {
	const source = exchange.payloadSource;
	const held = new Set(
		await db.providerPayloads
			.where({ source, key: { gte: from } })
			.pluck("key"),
	);
	const wanted: string[] = [];
	for (let d = from; d <= today; d = addDays(d, 1))
		if (isWeekday(d) && !held.has(d)) wanted.push(d);
	// The last few days first, so today's value is right early; then the
	// history, oldest first, so the series fills in without holes.
	const recent = wanted.filter((d) => d > addDays(today, -7)).reverse();
	const queue = [...recent, ...wanted.filter((d) => !recent.includes(d))];
	const batch = queue.slice(0, maxDays);
	report.daysRemaining += queue.length - batch.length;

	let refused: string | null = null;
	let files = 0;
	/** Past days nothing was published for: holidays, remembered so they are not asked for again. */
	const shut: string[] = [];
	const fetchDay = async (date: string) => {
		if (refused) return;
		for (const url of exchange.urls(date)) {
			const file = await fetchMarketFile(url, exchange.agent);
			const answer = exchange.read(file.status, file.bytes);
			if (answer === "file") {
				await savePayload({
					source,
					key: date,
					url,
					status: "ok",
					bytes: forKeeping(file.bytes),
				});
				report.daysFetched++;
				files++;
				return;
			}
			if (answer === "refused") {
				refused = `${exchange.name} answered ${file.status} for ${date}`;
				return;
			}
		}
		// For today, nothing published only means "not yet".
		if (date < today) shut.push(date);
	};
	for (let i = 0; i < batch.length && !refused; i += FETCH_AT_ONCE)
		await Promise.all(
			batch.slice(i, i + FETCH_AT_ONCE).map((date) =>
				fetchDay(date).catch((error) => {
					refused = `Could not reach ${exchange.name} for ${date}: ${error instanceof Error ? error.message : error}`;
				}),
			),
		);
	if (!refused && files === 0 && shut.length > MOST_DAYS_SHUT)
		refused = `${exchange.name} sent no price file for any of ${shut.length} weekdays`;
	if (refused) {
		report.problems.push(refused);
		return;
	}
	for (const date of shut)
		await savePayload({
			source,
			key: date,
			url: exchange.urls(date)[0] as string,
			status: "missing",
			bytes: null,
		});
}

// ── Closes for the shares it prices, from the files held ────────────────

export async function applyExchangeDays(
	exchange: ExchangeFiles,
	today: string,
	report: SyncReport,
): Promise<void> {
	const source = exchange.payloadSource;
	const instruments = await pricedBy(exchange).select(
		"id",
		"isin",
		"priceSource",
		"trackedSince",
		"pricedThrough",
		"name",
		"symbolCanonical",
	);
	if (instruments.length === 0) return;
	// A statement's word for a share is only a hint — and the first statement
	// to mention a share is whoever uploaded it. The exchange's own file says
	// what the ISIN is called and which company it is; that replaces the hint,
	// so announcements are never fetched under a symbol an upload made up.
	const named = new Map<string, { symbol: string; name: string | null }>();

	const from = instruments
		.map((i) => i.trackedSince as string)
		.sort()[0] as string;
	const held = await db.providerPayloads
		.where({ source, key: { gte: from, lte: today } })
		.order({ key: "ASC" })
		.select("key", "status");
	const fetched = new Set(held.map((h) => h.key));
	const days = held.filter((h) => h.status === "ok").map((h) => h.key);

	// `pricedThrough` is a frontier: every day up to it has been gone through
	// for that instrument. Files arrive out of order (the newest first, then
	// the history), so a day is read again until the frontier has passed it —
	// reading one twice adds nothing, and no day in between is ever skipped.
	const needs = (i: (typeof instruments)[number], day: string) =>
		day >= (i.trackedSince as string) &&
		(i.pricedThrough === null || day > i.pricedThrough);
	const todo = days.filter((day) => instruments.some((i) => needs(i, day)));

	const formerIsins = new Map<string, string[]>();
	for (const a of await db.instrumentAliases
		.where({
			aliasKind: "old_isin",
			instrumentId: { in: instruments.map((i) => i.id) },
		})
		.select("instrumentId", "alias"))
		formerIsins.set(a.instrumentId, [
			...(formerIsins.get(a.instrumentId) ?? []),
			a.alias,
		]);

	const found = new Set<string>();
	for (let offset = 0; offset < todo.length; offset += 20) {
		const files = await db.providerPayloads
			.where({ source, key: { in: todo.slice(offset, offset + 20) } })
			.order({ key: "ASC" })
			.select("key", "content");
		const bars: Bar[] = [];
		for (const file of files) {
			if (!file.content) continue;
			let closes: Map<string, string>;
			try {
				const rows = parseBhavcopy(file.content);
				closes = new Map(rows.map((row) => [row.isin, row.close]));
				for (const i of instruments) {
					if (named.get(i.id)?.name) continue;
					const row = rows.find((r) => r.isin === i.isin);
					if (!row?.symbol) continue;
					// Keep a name someone gave it; replace one that was only ever the symbol.
					const plain = i.name === i.symbolCanonical || i.name === row.symbol;
					named.set(i.id, {
						symbol: row.symbol,
						name: plain && row.name ? companyName(row.name) : null,
					});
				}
			} catch (error) {
				report.problems.push(
					`Could not read ${exchange.name}'s price file for ${file.key}: ${error}`,
				);
				continue;
			}
			// Built only if a share is missing under every number known for it.
			let byLine: Map<string, string[]> | null = null;
			for (const i of instruments) {
				if (!needs(i, file.key)) continue;
				const numbers = [i.isin as string, ...(formerIsins.get(i.id) ?? [])];
				let close = numbers.map((isin) => closes.get(isin)).find(Boolean);
				if (!close) {
					// A face-value split gives the share a new ISIN from the ex-date:
					// the one row on the same share line is the same share.
					const line = shareLineOf(i.isin as string);
					if (line) {
						if (!byLine) {
							byLine = new Map();
							for (const isin of closes.keys()) {
								const l = shareLineOf(isin);
								if (l) byLine.set(l, [...(byLine.get(l) ?? []), isin]);
							}
						}
						const candidates = byLine.get(line) ?? [];
						const next = candidates.length === 1 ? candidates[0] : undefined;
						if (next) {
							const was = i.isin as string;
							i.isin = await adoptIsin(i, next, file.key);
							formerIsins.set(i.id, [
								...new Set([...(formerIsins.get(i.id) ?? []), was, next]),
							]);
							close = closes.get(next);
						}
					}
				}
				if (!close) continue;
				bars.push({
					instrumentId: i.id,
					barDate: file.key,
					close,
					source: exchange.exchange,
				});
				found.add(i.id);
			}
		}
		report.barsWritten += await insertBars(bars);
	}

	for (const i of instruments) {
		const listed = named.get(i.id);
		if (!listed) continue;
		const name =
			listed.name ?? (i.name === i.symbolCanonical ? listed.symbol : i.name);
		if (listed.symbol !== i.symbolCanonical || name !== i.name)
			await db.instruments
				.where({ id: i.id })
				.update({ symbolCanonical: listed.symbol, name });
	}

	for (const i of instruments) {
		// Move the frontier to the last day before the first one not fetched yet.
		let frontier = i.pricedThrough;
		for (
			let d = frontier ? addDays(frontier, 1) : (i.trackedSince as string);
			d <= today;
			d = addDays(d, 1)
		) {
			if (isWeekday(d) && !fetched.has(d)) break;
			frontier = d;
		}
		const priced = found.has(i.id) && i.priceSource === null;
		if (frontier !== i.pricedThrough || priced)
			await db.instruments.where({ id: i.id }).update({
				pricedFrom: i.trackedSince,
				pricedThrough: frontier,
				// Seen on this exchange at least once: that is where its price comes from.
				...(priced ? { priceSource: exchange.exchange } : {}),
			});
	}
}

/**
 * What an exchange's file for a day says about some ISINs: that day's file,
 * or the last one held in the week before it (a holiday). Null if none is held.
 */
export async function fromDayFile(
	exchange: ExchangeFiles,
	date: string,
	isins: readonly string[],
): Promise<{
	day: string;
	rows: Map<string, { symbol: string; close: string }>;
} | null> {
	const file = await db.providerPayloads
		.where({
			source: exchange.payloadSource,
			status: "ok",
			key: { lte: date, gte: addDays(date, -7) },
		})
		.order({ key: "DESC" })
		.select("key", "content")
		.takeOptional();
	if (!file?.content) return null;
	const wanted = new Set(isins);
	return {
		day: file.key,
		rows: new Map(
			parseBhavcopy(file.content)
				.filter((row) => wanted.has(row.isin))
				.map((row) => [row.isin, { symbol: row.symbol, close: row.close }]),
		),
	};
}
