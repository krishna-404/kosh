import { db } from "@backend/db/db";
import {
	getRequestContext,
	requestContext,
} from "@backend/lib/request-context";
import { explainCredits } from "@backend/modules/corporate-actions/services/credits.corporate_actions.service";
import { syncCorporateActionFeed } from "@backend/modules/corporate-actions/services/feed.corporate_actions.service";
import { fetchSwapFilings } from "@backend/modules/corporate-actions/services/filings.corporate_actions.service";
import { proposeSwaps } from "@backend/modules/corporate-actions/services/swaps.corporate_actions.service";
import { verifyActions } from "@backend/modules/corporate-actions/services/verify.corporate_actions.service";
import { settleDividends } from "@backend/modules/dividends/services/dividends.service";
import { mergeDuplicateInstruments } from "@backend/modules/instruments/services/merge.instruments.service";
import {
	addDays,
	todayInIndia,
} from "@backend/modules/metrics/services/dates.metrics";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import { keepSectorIndices } from "@backend/modules/sectors/services/indices.sectors.service";
import {
	watchJob,
	watchSource,
} from "@backend/modules/team/services/health.team.service";
import { captureBackendException } from "@backend/utils/backend-error-tracking.utils";
import { logger } from "@backend/utils/logger.utils";
import { BSE, type ExchangeFiles, NSE } from "../lib/bhavcopy.market";
import {
	applyExchangeDays,
	fetchExchangeDays,
	moveUnlistedToBse,
	pricedBy,
} from "./exchange_prices.market.service";
import { resolveFunds, syncNavs } from "./funds.market.service";
import { emptyReport, type SyncReport } from "./report.market";
import { nameFromScrips, syncScripList } from "./scrips.market.service";

// Keeping prices up to date. A system job: it sees every account's
// instruments, so it always runs outside any one person's request.
//
//   1. Track: anything held in some account is priced from its first trade;
//      the benchmarks from the first day anyone has money in.
//   2. NSE: fetch each trading day's price file not held yet, keep it, and
//      read closes for the shares it prices (`exchange_prices`).
//   3. Funds (not listed on an exchange) and the benchmarks: NAV history per
//      scheme (`funds`).
//   4. BSE: once all of NSE's files are read, a share they never carried is
//      priced from BSE's daily files the same way.
//   5. Names for shares NSE does not list, from Dhan's public list.
//   6. Corporate actions: NSE's announcements by month, matched by ISIN;
//      broker credits nothing explains, for review; each action checked
//      against two sources; share swaps, with NSE's announcements around
//      each; then the dividends due on what is held.
//
// Before all that, instruments that turn out to be one share are folded
// into one (`mergeDuplicateInstruments`).
//
// Everything is resumable: a run does a bounded amount and says what is left.

const LEASE_MS = 10 * 60 * 1000;

interface SyncOptions {
	/** How many days' files to download at most from each exchange in this run. */
	maxDays?: number;
	/** "Today" as YYYY-MM-DD — fixed in tests. Defaults to the date in India. */
	today?: string;
}

// ── What needs pricing, and since when ──────────────────────────────────

async function trackInstruments(): Promise<void> {
	// When something turns out to have been held earlier than known, its
	// prices are gone through again from the new start.
	const held = await db.trades
		.unscope("default")
		.where({ isLive: true })
		.select("instrumentId", { since: (q) => q.min("tradeDate") })
		.group("instrumentId");
	for (const row of held)
		if (row.since) await trackFrom({ id: row.instrumentId }, row.since);

	// A merger's or demerger's company is held from the day the action counts.
	const reached = await db.corporateActions
		.where({ state: "applies", counterpartInstrumentId: { not: null } })
		.select("counterpartInstrumentId", { since: (q) => q.min("exDate") })
		.group("counterpartInstrumentId");
	for (const row of reached)
		if (row.counterpartInstrumentId && row.since)
			await trackFrom(
				{ id: row.counterpartInstrumentId },
				addDays(row.since, -7),
			);

	// The benchmarks are needed from the first day anyone has money in.
	const [firstTrade, firstFlow] = await Promise.all([
		db.trades.unscope("default").where({ isLive: true }).min("tradeDate"),
		db.cashFlows.unscope("default").where({ isLive: true }).min("flowDate"),
	]);
	const since = [firstTrade, firstFlow]
		.filter((d): d is string => typeof d === "string")
		.sort()[0];
	if (since) await trackFrom({ slug: { not: null } }, addDays(since, -7));

	// So are the shares and funds people chose to compare with.
	const views = await db.users.where({ view: { not: null } }).pluck("view");
	const chosen = new Set(
		views.flatMap((v) =>
			(v?.baselines ?? []).flatMap((b) =>
				b.kind === "instrument" ? [b.id] : [],
			),
		),
	);
	if (since)
		for (const id of chosen) await trackFrom({ id }, addDays(since, -7));

	// Each sector's yardstick, while anyone has traded a share in it.
	await keepSectorIndices();
}

/** Track these instruments from `since`, unless already tracked from that day or earlier. */
async function trackFrom(
	which: { id: string } | { slug: { not: null } },
	since: string,
): Promise<void> {
	await db.instruments
		.where(which)
		.whereOneOf({ trackedSince: null }, { trackedSince: { gt: since } })
		.update({ trackedSince: since, pricedFrom: null, pricedThrough: null });
}

/** Fetch and read one exchange's files for the shares it prices. True when nothing went wrong. */
async function exchangePrices(
	exchange: ExchangeFiles,
	today: string,
	maxDays: number,
	report: SyncReport,
): Promise<boolean> {
	const from = await pricedBy(exchange).min("trackedSince");
	if (!from) return true;
	const problems = report.problems.length;
	// Each source's tries are recorded: one failing twice running tells Kosh's team.
	await watchSource(
		`${exchange.exchange}_prices`,
		report.problems,
		async () => {
			await fetchExchangeDays(exchange, from, today, maxDays, report);
			await applyExchangeDays(exchange, today, report);
		},
	);
	return report.problems.length === problems;
}

// ── The run ─────────────────────────────────────────────────────────────

async function acquireLease(): Promise<boolean> {
	const now = Date.now();
	const taken = await db.marketState
		.where({ id: 1 })
		.whereOneOf(
			{ syncLeaseUntil: null },
			{ syncLeaseUntil: { lt: new Date(now) } },
		)
		.update({
			syncLeaseUntil: now + LEASE_MS,
		});
	return taken > 0;
}

async function run(options: SyncOptions): Promise<SyncReport> {
	const report = emptyReport();
	if (!(await acquireLease())) {
		report.problems.push("Another sync is running");
		return report;
	}
	const today = options.today ?? todayInIndia();
	try {
		const folded = await mergeDuplicateInstruments();
		if (folded > 0)
			logger.info({ folded }, "Folded instruments that were one share");
		await trackInstruments();
		const maxDays = options.maxDays ?? 60;
		const nseRead =
			(await exchangePrices(NSE, today, maxDays, report)) &&
			report.daysRemaining === 0;
		await watchSource("fund_prices", report.problems, async () => {
			// Only once NSE's files have been gone through can "not on NSE" be said.
			if (nseRead) await resolveFunds(report);
			await syncNavs(today, report);
		});
		if (nseRead) await moveUnlistedToBse();
		await exchangePrices(BSE, today, maxDays, report);
		// 5. Names for what NSE does not list. Not worth stopping the run for.
		const naming: string[] = [];
		await watchSource("share_list", naming, () => syncScripList(naming));
		await nameFromScrips();
		if (naming.length > 0)
			logger.warn({ problems: naming }, "Dhan's list of shares");
		// 6. Corporate actions, each applying only once two sources agree.
		const feed = await watchSource(
			"nse_corporate_actions",
			report.problems,
			() => syncCorporateActionFeed(today, report.problems),
		);
		report.actionsFound = feed.stored;
		report.monthsRemaining = feed.monthsRemaining;
		report.actionsApplied = (await verifyActions()).nowApplying;
		// After the check: a credit is measured against holdings with what now applies.
		await explainCredits();
		// A share that became another's with no announcement Kosh reads: a merger,
		// counted once NSE's notice of the scheme turns up for it.
		const swaps = await proposeSwaps();
		const filings = await watchSource(
			"nse_announcements",
			report.problems,
			() => fetchSwapFilings(today, report.problems),
		);
		if (swaps + filings > 0)
			report.actionsApplied += (await verifyActions()).nowApplying;
		report.dividendsFound = await settleDividends();
	} finally {
		const note =
			report.problems.length > 0
				? report.problems.slice(0, 3).join("; ")
				: `${report.daysFetched} days fetched, ${report.barsWritten} prices added${report.daysRemaining > 0 ? `, ${report.daysRemaining} days still to fetch` : ""}`;
		await db.marketState.where({ id: 1 }).update({
			syncLeaseUntil: null,
			lastSyncAt: Date.now(),
			lastSyncNote: note,
			lastSyncOk: report.problems.length === 0,
		});
		if (report.barsWritten > 0)
			await db.marketState.where({ id: 1 }).increment("pricesVersion");
		// Open screens read again: new prices, or corporate actions and dividends settled across accounts.
		if (report.barsWritten + report.actionsApplied + report.dividendsFound > 0)
			announceQuietly({ type: "prices" });
	}
	return report;
}

/** Bring prices up to date. Bounded per run; see `SyncReport.daysRemaining`. */
export function syncMarketData(options: SyncOptions = {}): Promise<SyncReport> {
	// Never inside someone's request scope: this job is about every account.
	return getRequestContext()
		? requestContext.exit(() => run(options))
		: run(options);
}

let background: Promise<void> | null = null;

/**
 * Start a sync without waiting for it, and keep going until nothing is left
 * to fetch (or it cannot go on). One at a time per process.
 */
/**
 * Ask for a sync from inside a request.
 *
 * A request must not start the sync itself: Node carries the request's
 * async context — including the database transaction an upload runs in —
 * into anything the request schedules, so a sync started from there would
 * later run its queries on a connection that transaction has already given
 * back. Instead the request only raises this flag, and a timer created at
 * server start (`watchForSyncRequests`, with no request around it) notices.
 */
let syncWanted = false;
export function requestMarketSync(): void {
	syncWanted = true;
}

/** Started once, at boot, outside any request. Returns how to stop it. */
export function watchForSyncRequests(everyMs = 2000): () => void {
	const timer = setInterval(() => {
		if (!syncWanted) return;
		syncWanted = false;
		kickMarketSync();
	}, everyMs);
	timer.unref();
	return () => clearInterval(timer);
}

export function kickMarketSync(): void {
	if (background) return;
	background = watchJob("Market data sync", async () => {
		for (let round = 0; round < 200; round++) {
			const report = await syncMarketData({ maxDays: 120 });
			if (report.problems.length > 0) {
				logger.warn(
					{ problems: report.problems },
					"Market data sync stopped early",
				);
				return;
			}
			if (report.daysRemaining === 0 && report.monthsRemaining === 0) return;
		}
	})
		.catch((error) => {
			// Logged and sent to Sentry: a failing sync only logged went unseen.
			logger.error({ error }, "Market data sync failed");
			captureBackendException(error, {
				captureAll: true,
				tags: { handler: "market_sync" },
			});
		})
		.finally(() => {
			background = null;
		});
}
