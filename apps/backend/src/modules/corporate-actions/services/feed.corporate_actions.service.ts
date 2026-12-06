import { db } from "@backend/db/db";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
import { fetchMarketFile } from "@backend/modules/market-data/services/fetcher.market";
import {
	type FeedRow,
	type ReadAction,
	readAnnouncement,
} from "@connected-repo/corporate-actions/announcement";

// NSE's corporate-actions feed, a month at a time for every listed company.
// Each row carries the share's ISIN, so an announcement is matched to a
// share by ISIN — never by a symbol, which changes and differs between
// exchange, broker and data vendor. A system job, run by the market sync.

const SOURCE = "nse_corp_actions_month";
const DAY_MS = 86_400_000;
/** A month still open to new announcements is asked again after this long. */
const REFETCH_AFTER_MS = 20 * 60 * 60 * 1000;
/** Months fetched per run at most; the rest wait for the next one. */
const MONTHS_PER_RUN = 24;

const ddmmyyyy = (date: string): string => date.split("-").reverse().join("-");
const addDays = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
const lastDayOf = (month: string): string =>
	addDays(`${nextMonth(month)}-01`, -1);
function nextMonth(month: string): string {
	const [y, m] = month.split("-").map(Number) as [number, number];
	return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

const corporateActionsUrl = (from: string, to: string): string =>
	`https://www.nseindia.in/api/corporates-corporateActions?index=equities&from_date=${ddmmyyyy(from)}&to_date=${ddmmyyyy(to)}`;

interface FeedReport {
	monthsFetched: number;
	monthsRemaining: number;
	/** New announcements stored for shares someone holds. */
	stored: number;
}

/**
 * Fetch the months not held yet (and re-ask the open ones), then store every
 * announcement whose ISIN is a share Kosh knows. Bounded per run.
 */
export async function syncCorporateActionFeed(
	today: string,
	problems: string[],
): Promise<FeedReport> {
	const report: FeedReport = {
		monthsFetched: 0,
		monthsRemaining: 0,
		stored: 0,
	};
	const since = await db.instruments
		.where({ trackedSince: { not: null }, slug: null })
		.min("trackedSince");
	if (!since) return report;

	// Announcements come up to a few weeks ahead of the ex-date.
	const last = addDays(today, 60).slice(0, 7);
	const months: string[] = [];
	for (let m = since.slice(0, 7); m <= last; m = nextMonth(m)) months.push(m);
	const held = new Map(
		(
			await db.providerPayloads
				.where({ source: SOURCE, key: { in: months } })
				.select("key", "fetchedAt")
		).map((p) => [p.key, p.fetchedAt]),
	);
	// A month whose last ex-date is three weeks gone will not change; the rest are asked again.
	const open = (month: string) => lastDayOf(month) >= addDays(today, -21);
	const wanted = months.filter(
		(m) =>
			!held.has(m) ||
			(open(m) && Date.now() - (held.get(m) ?? 0) > REFETCH_AFTER_MS),
	);
	// The newest first: what is about to happen matters before the history.
	const queue = [...wanted].reverse();
	report.monthsRemaining = Math.max(0, queue.length - MONTHS_PER_RUN);

	for (const month of queue.slice(0, MONTHS_PER_RUN)) {
		const url = corporateActionsUrl(`${month}-01`, lastDayOf(month));
		try {
			const file = await fetchMarketFile(url);
			if (file.status !== 200) {
				problems.push(
					`NSE answered ${file.status} for corporate actions in ${month}`,
				);
				report.monthsRemaining += 1;
				break; // A refusal is not about one month: stop asking for now.
			}
			const body: unknown = JSON.parse(file.bytes.toString("utf8"));
			if (!Array.isArray(body)) throw new Error("not a list");
			const data = {
				url,
				status: "ok",
				sizeBytes: file.bytes.length,
				content: file.bytes,
				fetchedAt: Date.now(),
			};
			const kept = await db.providerPayloads
				.where({ source: SOURCE, key: month })
				.update(data);
			if (kept === 0)
				await db.providerPayloads.create({
					source: SOURCE,
					key: month,
					...data,
				});
			report.monthsFetched++;
		} catch (error) {
			problems.push(
				`Could not read NSE's corporate actions for ${month}: ${error instanceof Error ? error.message : error}`,
			);
			break;
		}
	}

	report.stored = await storeAnnouncements();
	return report;
}

/** What was last read into `corporate_actions`, so an unchanged set of files and shares is not read again. */
let readFor = "";

/**
 * Read every month held into `corporate_actions`, for the shares Kosh knows.
 * Re-read when a month or a share is added, so a share bought later finds
 * the announcements already fetched. Idempotent (the same announcement is
 * the same row).
 */
async function storeAnnouncements(): Promise<number> {
	const [files, shares] = await Promise.all([
		db.providerPayloads
			.where({ source: SOURCE })
			.select({ count: (q) => q.count(), last: (q) => q.max("fetchedAt") })
			.take(),
		db.instruments
			.where({ slug: null })
			.select({ count: (q) => q.count(), last: (q) => q.max("updatedAt") })
			.take(),
	]);
	const key = `${files.last}:${files.count}|${shares.count}:${shares.last}`;
	if (key === readFor) return 0;

	const storedFiles = await db.providerPayloads
		.where({ source: SOURCE, status: "ok" })
		.select("key", "content");
	const read = storedFiles.flatMap((file) => {
		if (!file.content) return [];
		try {
			const body: unknown = JSON.parse(
				Buffer.from(file.content).toString("utf8"),
			);
			return Array.isArray(body)
				? (body as FeedRow[]).flatMap(readAnnouncement)
				: [];
		} catch {
			return [];
		}
	});
	const byIsin = await findInstrumentsByIsin([
		...new Set(read.flatMap((a) => (a.isin ? [a.isin] : []))),
	]);

	const rows = read.flatMap((a) => {
		const instrumentId = a.isin ? byIsin.get(a.isin) : undefined;
		return instrumentId ? [{ ...a, instrumentId }] : [];
	});
	let stored = 0;
	for (let i = 0; i < rows.length; i += 200)
		stored += await storeChunk(rows.slice(i, i + 200));
	await forgetUnread(rows);
	readFor = key;
	return stored;
}

type Stored = ReadAction & { instrumentId: string };

const keyOf = (r: {
	instrumentId: string;
	exDate: string;
	actionType: string;
	rawText: string;
}) => `${r.instrumentId}|${r.exDate}|${r.actionType}|${r.rawText}`;

/** Equal as numbers ("2.000000000000" is 2); nothing equals only nothing. */
const sameNumber = (a: string | number | null, b: string | number | null) =>
	a === null || b === null ? a === b : Number(a) === Number(b);
/** Equal as JSON, whatever the order of the keys (jsonb keeps its own). */
const canonical = (value: unknown): string =>
	JSON.stringify(value, (_key, v: unknown) =>
		v && typeof v === "object" && !Array.isArray(v)
			? Object.fromEntries(
					Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
				)
			: v,
	);

/**
 * The same announcement is the same row. Read again by a better reader, a
 * row no reviewer has decided takes the new reading (an amount found, a
 * distribution's parts); a decided one keeps what the reviewer said.
 * Returns how many rows were added or changed.
 */
async function storeChunk(chunk: Stored[]): Promise<number> {
	const existing = new Map(
		(
			await db.corporateActions
				.where({
					source: "nse",
					instrumentId: { in: [...new Set(chunk.map((a) => a.instrumentId))] },
				})
				.select(
					"id",
					"instrumentId",
					"exDate",
					"actionType",
					"rawText",
					"quantityFactor",
					"amountPerShare",
					"confidence",
					"amountParts",
					"reviewedAt",
				)
		).map((r) => [keyOf(r), r]),
	);
	const fresh = new Map<string, Stored>();
	const changed: { id: string; a: Stored }[] = [];
	for (const a of chunk) {
		const was = existing.get(keyOf(a));
		if (!was) fresh.set(keyOf(a), a);
		else if (
			was.reviewedAt === null &&
			!(
				sameNumber(was.quantityFactor, a.quantityFactor) &&
				sameNumber(was.amountPerShare, a.amountPerShare) &&
				was.confidence === a.confidence &&
				canonical(was.amountParts) === canonical(a.parts)
			)
		)
			changed.push({ id: was.id, a });
	}
	const reading = (a: Stored) => ({
		quantityFactor: a.quantityFactor === null ? null : String(a.quantityFactor),
		amountPerShare: a.amountPerShare,
		confidence: a.confidence,
		amountParts: a.parts,
	});
	const added =
		fresh.size === 0
			? []
			: await db.corporateActions
					.createMany(
						[...fresh.values()].map((a) => ({
							...reading(a),
							instrumentId: a.instrumentId,
							actionType: a.actionType,
							exDate: a.exDate,
							recordDate: a.recordDate,
							rawText: a.rawText,
							source: "nse",
							state: "review" as const,
							confirmations: [{ source: "nse_feed" as const }],
						})),
					)
					// Another run got there first: the row is the same announcement.
					.onConflictDoNothing()
					.pluck("id");
	for (const { id, a } of changed)
		await db.corporateActions.find(id).update(reading(a));
	return added.length + changed.length;
}

/**
 * A row the reader no longer makes — read now as another kind (a bonus in
 * preference shares is not a bonus in shares), or gone from NSE's file — is
 * removed while nobody has decided it, nothing applies from it and no
 * dividend rests on it. It was only ever a reading of the stored file.
 */
async function forgetUnread(
	rows: {
		instrumentId: string;
		exDate: string;
		actionType: string;
		rawText: string;
	}[],
): Promise<void> {
	const instrumentIds = [...new Set(rows.map((r) => r.instrumentId))];
	if (instrumentIds.length === 0) return;
	const read = new Set(rows.map(keyOf));
	const standing = await db.corporateActions
		.where({
			source: "nse",
			reviewedAt: null,
			state: { not: "applies" },
			instrumentId: { in: instrumentIds },
		})
		.whereNotExists(
			db.dividends.unscope("default"),
			"dividends.corporateActionId",
			"corporate_actions.id",
		)
		.select("id", "instrumentId", "exDate", "actionType", "rawText");
	const unread = standing.filter((r) => !read.has(keyOf(r))).map((r) => r.id);
	if (unread.length > 0)
		await db.corporateActions.where({ id: { in: unread } }).delete();
}

/** Tests only: read the files again on the next run. */
export const forgetFeedReads = (): void => {
	readFor = "";
};
