import { formatDate, formatDateShort } from "@connected-repo/ui-mui/format/date";
import {
	type Connection,
	isConnectableBroker,
	SYNC_STEPS,
	type SyncProgress,
	type SyncResult,
	type SyncStep,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { DirectoryAccount } from "@connected-repo/zod-schemas/kosh/people.zod";

/** What the card's tag says: syncing beats everything, then whether the login still holds. */
type ConnectionTag = "syncing" | "connected" | "needs_login" | null;

export const connectionTag = (c: Pick<Connection, "state" | "syncing">): ConnectionTag =>
	c.syncing ? "syncing" : c.state === "connected" ? "connected" : c.state === "needs_login" ? "needs_login" : null;

/** A broker's rows for shares that came without a trade (bonus, split, IPO allotment, transfer in). */
const SHARE_CREDIT = "SHARE_CREDIT";

/** How many trades Kosh left out (futures and options, commodities…). */
export const skippedCount = (result: Pick<SyncResult, "skipped"> | null): number =>
	result
		? Object.entries(result.skipped).reduce((n, [segment, v]) => (segment === SHARE_CREDIT ? n : n + v), 0)
		: 0;

/** How many share credits Kosh left to corporate actions and the holdings check. */
export const creditCount = (result: Pick<SyncResult, "skipped"> | null): number =>
	result?.skipped[SHARE_CREDIT] ?? 0;

/** What a sync changed, for refreshing: anything added means the figures move. */
export const syncAdded = (result: SyncResult): number =>
	(result.trades?.added ?? 0) + (result.ledger?.added ?? 0) + (result.holdings?.added ?? 0);

/** The broker's redirect carries `?tokenId=` — sometimes after a trailing slash, sometimes with other words. */
export const tokenIdFrom = (search: string): string | null => {
	const params = new URLSearchParams(search);
	const value = params.get("tokenId") ?? params.get("tokenid") ?? params.get("token_id");
	return value?.trim() ? value.trim() : null;
};

/** Whether to offer connecting this account: an owner, a connectable broker, not logged in. */
export const canConnect = (account: Pick<DirectoryAccount, "myLevel" | "broker" | "connection">): boolean =>
	account.myLevel === "owner" && isConnectableBroker(account.broker) && account.connection !== "connected";

// ─── A sync as it runs ──────────────────────────────────────────────────

/**
 * Where a screen stands with a sync: the server says one runs, this screen's
 * own is out with nothing back yet, or neither (show the last result).
 */
export type SyncPhase = "running" | "starting" | "idle";

/** A sync this screen asked for and is waiting on, with the last sync it knew of when it asked. */
export interface OwnSync {
	before: number | null;
}

/**
 * Progress while the server says a sync runs, or while this screen's own
 * request is out and no new result has come back; the last result
 * otherwise. A new `lastSyncAt` means ours finished, even before its answer
 * arrives — so the screen goes from progress straight to the result.
 */
export const syncPhase = (
	c: Pick<Connection, "syncing" | "lastSyncAt">,
	own: OwnSync | null,
): SyncPhase => (c.syncing ? "running" : own && c.lastSyncAt === own.before ? "starting" : "idle");

export type StepState = "done" | "now" | "to_come";

export interface SyncChecklistItem {
	step: SyncStep;
	state: StepState;
	/** Rows found so far; null for saving, and for a part not reached. */
	found: number | null;
}

/**
 * The four steps in run order, each done, under way or to come, with what
 * each has found. Before the first report, all are to come.
 */
export const syncChecklist = (
	progress: Pick<SyncProgress, "step" | "found"> | null,
): SyncChecklistItem[] => {
	const at = progress ? SYNC_STEPS.indexOf(progress.step) : -1;
	return SYNC_STEPS.map((step, i) => {
		const state: StepState = i < at ? "done" : i === at ? "now" : "to_come";
		return {
			step,
			state,
			found: !progress || step === "saving" || state === "to_come" ? null : progress.found[step],
		};
	});
};

/**
 * How far through the current step, 0 to 1, counted in windows read: "2 of 8"
 * is 1/8 (one window done). Null when there is nothing to measure — no
 * window, or only one.
 */
export const stepFraction = (progress: Pick<SyncProgress, "window"> | null): number | null => {
	const w = progress?.window;
	if (!w || w.count < 2) return null;
	return Math.min(1, Math.max(0, (w.index - 1) / w.count));
};

/** A span of days, formatted for words: "1 Apr" – "30 Jun 2024". */
export interface SpanEnds {
	/** The start drops its year when the end shares it. */
	from: string;
	/** Null when the span is one day. */
	to: string | null;
	/** The span runs to the day the sync reads up to — say "today". */
	endsToday: boolean;
}

/** `through` is the last day the sync reads (the server's today when it started). */
export const spanEnds = (span: { from: string; to: string }, through: string): SpanEnds => {
	const endsToday = span.to >= through;
	if (span.from === span.to) return { from: formatDate(span.from), to: null, endsToday };
	const sameYear = span.from.slice(0, 4) === span.to.slice(0, 4);
	return {
		from: sameYear ? formatDateShort(span.from) : formatDate(span.from),
		to: formatDate(span.to),
		endsToday,
	};
};

/** The window being read, for the headline: its days, and its place among all (when several). */
export interface WindowWords {
	span: SpanEnds;
	place: { index: number; count: number } | null;
}

export const windowWords = (progress: Pick<SyncProgress, "window" | "to">): WindowWords | null => {
	const w = progress.window;
	if (!w) return null;
	return {
		span: spanEnds(w, progress.to),
		place: w.count > 1 ? { index: w.index, count: w.count } : null,
	};
};

/** Time since the sync started, in whole hours, minutes and seconds (never below zero). */
export const elapsedParts = (
	startedAt: number,
	now: number,
): { hours: number; minutes: number; seconds: number } => {
	const total = Math.max(0, Math.floor((now - startedAt) / 1000));
	return {
		hours: Math.floor(total / 3600),
		minutes: Math.floor((total % 3600) / 60),
		seconds: total % 60,
	};
};

/** A running sync that has not moved for this long has probably stalled. */
export const SYNC_STALL_MS = 90_000;

export const isStalled = (progress: Pick<SyncProgress, "at"> | null, now: number): boolean =>
	progress !== null && now - progress.at > SYNC_STALL_MS;
