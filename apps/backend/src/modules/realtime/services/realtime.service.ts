import { EventEmitter } from "node:events";
import { dbConfig } from "@backend/db/config.db";
import { db } from "@backend/db/db";
import { logger } from "@backend/utils/logger.utils";
import {
	type RealtimeChange,
	type RealtimeEvent,
	realtimeChangeZod,
} from "@connected-repo/zod-schemas/realtime/realtime.zod";
import pg from "pg";

/**
 * Live updates (ported from MyPropInfo's one SSE stream; Postgres
 * LISTEN/NOTIFY in place of Redis pub/sub). A change is announced with
 * `pg_notify`, which Postgres delivers only once the transaction commits —
 * a change that rolls back is never told. Each server process keeps one
 * listening connection and hands every change to the streams it serves; a
 * stream passes on only what its person can see.
 */
const CHANNEL = "kosh_realtime";
/** A quiet stream says so this often, so no proxy closes it as idle. */
const PING_MS = 25_000;
const RECONNECT_MS = 5_000;

/** Tell every server that something changed. Inside a transaction: told on commit. */
export async function announce(change: RealtimeChange): Promise<void> {
	// raw-sql: NOTIFY (ADR-022), sent inside the caller's transaction; the ORM has no method for it.
	await db.$query`SELECT pg_notify(${CHANNEL}, ${JSON.stringify(change)})`;
}

/** Announce, never throwing: a live update that cannot be sent never fails what caused it. */
export function announceQuietly(change: RealtimeChange): void {
	void announce(change).catch((error) =>
		logger.warn({ err: error, change }, "Could not announce a change"),
	);
}

const changes = new EventEmitter();
changes.setMaxListeners(0);
let client: pg.Client | null = null;
let connecting: Promise<void> | null = null;
let stopped = false;
const closers = new Set<() => void>();

async function listen(): Promise<void> {
	if (client || connecting || stopped) return;
	connecting = (async () => {
		const next = new pg.Client({
			connectionString: dbConfig.databaseURL,
			keepAlive: true,
		});
		const reconnect = () => {
			if (client === next) client = null;
			void next.end().catch(() => undefined);
			if (!stopped && changes.listenerCount("change") > 0)
				setTimeout(() => void listen(), RECONNECT_MS).unref();
		};
		next.on("error", (error) => {
			logger.warn(
				{ err: error },
				"Live updates lost their database connection",
			);
			reconnect();
		});
		next.on("end", reconnect);
		next.on("notification", (message) => {
			if (message.channel !== CHANNEL || !message.payload) return;
			try {
				const parsed = realtimeChangeZod.safeParse(JSON.parse(message.payload));
				if (parsed.success) changes.emit("change", parsed.data);
			} catch {
				// Not ours.
			}
		});
		await next.connect();
		// raw-sql: LISTEN on this process's own connection (ADR-022); a constant channel name, no values.
		await next.query(`LISTEN ${CHANNEL}`);
		client = next;
	})()
		.catch((error) => {
			logger.warn({ err: error }, "Live updates could not listen");
			if (!stopped) setTimeout(() => void listen(), RECONNECT_MS).unref();
		})
		.finally(() => {
			connecting = null;
		});
	return connecting;
}

/** Whether a person can see an account now: a live grant on it, or on its holder. */
async function canSee(userId: string, accountId: string): Promise<boolean> {
	const account = await db.brokerAccounts
		.unscope("default")
		.where({ id: accountId })
		.select("personId")
		.takeOptional();
	if (!account) return false;
	const now = Date.now();
	const grants = await db.accessGrants
		.where({
			revokedAt: null,
			userId,
			OR: [{ accountId }, { personId: account.personId, accountId: null }],
		})
		.select("expiresAt");
	return grants.some(
		(grant) => grant.expiresAt === null || grant.expiresAt > now,
	);
}

/** What one person is told of a change, or nothing. */
export async function eventFor(
	userId: string,
	change: RealtimeChange,
): Promise<RealtimeEvent | null> {
	switch (change.type) {
		case "ledger":
			return (await canSee(userId, change.accountId))
				? { type: "ledger" }
				: null;
		case "access":
			return change.userIds.includes(userId) ? { type: "access" } : null;
		case "prices":
			return { type: "prices" };
	}
}

/**
 * One person's stream: what they can see that changed, and a ping while
 * quiet. Ends when the request is aborted or the server shuts down.
 */
export async function* streamFor(
	userId: string,
	signal: AbortSignal | undefined,
): AsyncGenerator<RealtimeEvent> {
	void listen();
	const queue: RealtimeChange[] = [];
	let wake: (() => void) | null = null;
	let isOpen = true;
	const nudge = () => {
		wake?.();
		wake = null;
	};
	const onChange = (change: RealtimeChange) => {
		queue.push(change);
		nudge();
	};
	const close = () => {
		isOpen = false;
		nudge();
	};
	changes.on("change", onChange);
	closers.add(close);
	signal?.addEventListener("abort", close);
	try {
		while (isOpen && !signal?.aborted) {
			const change = queue.shift();
			if (change) {
				const event = await eventFor(userId, change);
				if (event) yield event;
				continue;
			}
			const timer = setTimeout(nudge, PING_MS);
			await new Promise<void>((resolve) => {
				wake = resolve;
			});
			clearTimeout(timer);
			if (isOpen && queue.length === 0 && !signal?.aborted)
				yield { type: "ping" };
		}
	} finally {
		changes.off("change", onChange);
		closers.delete(close);
		signal?.removeEventListener("abort", close);
	}
}

/** On shutdown: end every stream (they hold requests open) and stop listening. */
export async function stopRealtime(): Promise<void> {
	stopped = true;
	for (const close of closers) close();
	const current = client;
	client = null;
	await current?.end().catch(() => undefined);
}
