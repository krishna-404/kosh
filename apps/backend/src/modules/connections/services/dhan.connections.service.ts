import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { requestContext } from "@backend/lib/request-context";
import { sha256HexOfBytes } from "@backend/modules/imports/lib/hash.imports";
import {
	type Analysis,
	analyzeHoldingRows,
	analyzeLedger,
	analyzeTradebook,
	applyAnalysis,
} from "@backend/modules/imports/services/import.service";
import {
	addDays,
	todayInIndia,
} from "@backend/modules/metrics/services/dates.metrics";
import {
	loadAccess,
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import { notifyQuestions } from "@backend/modules/portfolio/services/notify.portfolio.service";
import { logger } from "@backend/utils/logger.utils";
import {
	dhanSymbols,
	normaliseDhanHoldings,
	normaliseDhanLedger,
	normaliseDhanTrades,
} from "@connected-repo/broker-parsers/dhan/api";
import { classifyDhanLedgerLine } from "@connected-repo/broker-parsers/dhan/ledger-classifier";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import type {
	ZerodhaLedgerLine,
	ZerodhaLedgerMeta,
} from "@connected-repo/broker-parsers/zerodha/ledger";
import type {
	DhanAppSave,
	DhanConnection,
	SyncPart,
	SyncResult,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { ORPCError } from "@orpc/server";
import {
	consumeConsent,
	type DhanApp,
	DhanError,
	dhanLoginUrl,
	generateConsent,
	getHoldings,
	getLedger,
	getTrades,
	renewToken,
} from "../lib/dhan.client";
import { open, seal } from "../lib/secret_box";

// An account kept up to date from Dhan's API. Every sync goes through the
// statement pipeline: the API's answer is kept verbatim as the batch's file,
// read into the same rows a downloaded statement gives, checked the same way
// (duplicates, the ledger's running balance) and applied all-or-nothing per
// part — so a sync shows in Statements and can be undone like an upload.

/** A login started more than this long ago is not finished. */
const LOGIN_WINDOW_MS = 30 * 60 * 1000;
/** A sync marked running for longer than this has died; another may start. */
const SYNC_STALE_MS = 15 * 60 * 1000;
/** Don't start a sync on a token about to run out. */
const TOKEN_MARGIN_MS = 2 * 60 * 1000;
/**
 * Dhan's statements are read a year at a time. (One call covered eleven
 * years of a real account's ledger in under 5 s; a year keeps each answer
 * small for a busy account. Trades come 20 to a page within a window.)
 */
const WINDOW_DAYS = 365;
/** Dhan opened to customers in 2021; nothing is older. */
export const DHAN_EARLIEST = "2020-01-01";
/** Each sync reads this far back over the last, for lines Dhan posts late. */
const OVERLAP_DAYS = 7;

export const dhanRedirectUrl = (accountId: string) =>
	`${env.WEBAPP_URL.replace(/\/+$/, "")}/accounts/${accountId}/dhan`;

type Row = NonNullable<Awaited<ReturnType<typeof findConnection>>>;

const findConnection = (accountId: string) =>
	db.brokerConnections.findByOptional({ accountId });

async function dhanAccount(accountId: string) {
	const account = await db.brokerAccounts
		.find(accountId)
		.select("id", "broker", "openedAt");
	if (account.broker !== "dhan")
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: "Only a Dhan account can be connected to Dhan.",
		});
	return account;
}

const appOf = (row: Row): DhanApp | null =>
	row.clientId && row.apiKeySealed && row.apiSecretSealed
		? {
				clientId: row.clientId,
				apiKey: open(row.apiKeySealed),
				apiSecret: open(row.apiSecretSealed),
			}
		: null;

const tokenOf = (row: Row, now = Date.now()): string | null =>
	row.accessTokenSealed &&
	row.tokenExpiresAt &&
	row.tokenExpiresAt > now + TOKEN_MARGIN_MS
		? open(row.accessTokenSealed)
		: null;

const dhanProblem = (error: DhanError) =>
	new ORPCError("BAD_REQUEST", {
		status: 400,
		message: error.login ? `Dhan refused: ${error.message}` : error.message,
		data: { code: error.login ? "dhan_login" : "dhan_error" },
	});

// ─── Status ─────────────────────────────────────────────────────────────

export async function getDhanConnection(
	accountId: string,
): Promise<DhanConnection> {
	const level = requireAccountLevel(accountId, "view");
	const account = await db.brokerAccounts.find(accountId).select("broker");
	const row = await findConnection(accountId);
	const now = Date.now();
	const live = row && !row.disconnectedAt ? row : null;
	return {
		accountId,
		available: account.broker === "dhan",
		state: !live?.apiKeySealed
			? "not_set_up"
			: live.accessTokenSealed &&
					(live.tokenExpiresAt ?? 0) > now + TOKEN_MARGIN_MS
				? "connected"
				: "needs_login",
		redirectUrl: dhanRedirectUrl(accountId),
		clientId: live?.clientId ?? null,
		apiKeyEnding: live?.apiKeyEnding ?? null,
		appSavedAt: live?.appSavedAt ?? null,
		loggedInAs: live?.loggedInAs ?? null,
		tokenExpiresAt: live?.tokenExpiresAt ?? null,
		syncing: !!live?.syncingSince && live.syncingSince > now - SYNC_STALE_MS,
		lastSyncAt: row?.lastSyncAt ?? null,
		lastSync: row?.lastSync ?? null,
		syncedThrough: row?.syncedThrough ?? null,
		canManage: level === "owner",
		canSync: level !== "view",
	};
}

// ─── Setting up and logging in (owners) ─────────────────────────────────

/** Keep the holder's Dhan API key and secret, sealed. Replacing them ends the current login. */
/**
 * One Dhan client feeds one Kosh account. The same client connected to two
 * accounts would bring every trade in twice, so the second is refused.
 * Checked across all accounts (unscoped): the other may be one this person
 * can't see. Only connections that have logged in count, so an abandoned
 * setup doesn't block anyone.
 */
async function refuseClientElsewhere(
	clientId: string,
	accountId: string,
): Promise<void> {
	const other = await db.brokerConnections
		.unscope("default")
		.where({
			broker: "dhan",
			clientId,
			disconnectedAt: null,
			loggedInByUserId: { not: null },
		})
		.whereNot({ accountId })
		.exists();
	if (other)
		throw new ORPCError("CONFLICT", {
			status: 409,
			message: `Dhan client ${clientId} is already connected to another account in Kosh. Disconnect it there first — the same Dhan account connected twice would bring everything in twice.`,
			data: { code: "client_elsewhere" },
		});
}

export async function saveDhanApp(input: DhanAppSave): Promise<void> {
	requireAccountLevel(input.accountId, "owner");
	const { userId } = requireAccess();
	await dhanAccount(input.accountId);
	await refuseClientElsewhere(input.clientId, input.accountId);
	const values = {
		clientId: input.clientId,
		apiKeySealed: seal(input.apiKey),
		apiSecretSealed: seal(input.apiSecret),
		apiKeyEnding: input.apiKey.slice(-4),
		appSavedAt: Date.now(),
		appSavedByUserId: userId,
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		accessTokenSealed: null,
		tokenExpiresAt: null,
		loggedInAs: null,
		loggedInByUserId: null,
		disconnectedAt: null,
	};
	const row = await findConnection(input.accountId);
	if (row) await db.brokerConnections.find(row.id).update(values);
	else
		await db.brokerConnections.create({
			accountId: input.accountId,
			broker: "dhan",
			...values,
		});
}

/** Start a login: Dhan makes a consent, and the browser is sent to Dhan to log in. */
export async function startDhanLogin(
	accountId: string,
): Promise<{ loginUrl: string }> {
	requireAccountLevel(accountId, "owner");
	const { userId } = requireAccess();
	await dhanAccount(accountId);
	const row = await findConnection(accountId);
	const app = row && !row.disconnectedAt ? appOf(row) : null;
	if (!row || !app)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: "Add your Dhan API key first.",
		});
	let consentId: string;
	try {
		consentId = await generateConsent(app);
	} catch (error) {
		if (error instanceof DhanError) throw dhanProblem(error);
		throw error;
	}
	await db.brokerConnections.find(row.id).update({
		consentId,
		consentStartedAt: Date.now(),
		consentByUserId: userId,
	});
	return { loginUrl: dhanLoginUrl(consentId) };
}

/**
 * Dhan sent the browser back with a tokenId. Only the owner who started this
 * login, within half an hour, can finish it; and the Dhan login must be the
 * client the key was saved for — so nobody can attach their own Dhan login
 * to someone else's account, or the other way round.
 */
export async function finishDhanLogin(input: {
	accountId: string;
	tokenId: string;
}) {
	requireAccountLevel(input.accountId, "owner");
	const { userId } = requireAccess();
	const row = await findConnection(input.accountId);
	const app = row && !row.disconnectedAt ? appOf(row) : null;
	if (!row || !app)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: "Add your Dhan API key first.",
		});
	if (
		!row.consentId ||
		row.consentByUserId !== userId ||
		(row.consentStartedAt ?? 0) < Date.now() - LOGIN_WINDOW_MS
	)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message:
				"This Dhan login has run out or was started by someone else. Start it again from the account.",
			data: { code: "login_expired" },
		});
	let token: Awaited<ReturnType<typeof consumeConsent>>;
	try {
		token = await consumeConsent(app, input.tokenId);
	} catch (error) {
		if (error instanceof DhanError) throw dhanProblem(error);
		throw error;
	}
	if (token.clientId !== app.clientId)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: `You logged in to Dhan as client ${token.clientId}, but this account is set up for client ${app.clientId}. Log in with the right Dhan account.`,
			data: { code: "wrong_client" },
		});
	await refuseClientElsewhere(token.clientId, input.accountId);
	await db.brokerConnections.find(row.id).update({
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		accessTokenSealed: seal(token.accessToken),
		tokenExpiresAt: token.expiresAt,
		loggedInAs: token.name,
		loggedInByUserId: userId,
	});
	return { loggedInAs: token.name, tokenExpiresAt: token.expiresAt };
}

/** Forget the key, secret and login. What was already brought in stays (undo it like any upload). */
export async function disconnectDhan(accountId: string): Promise<void> {
	requireAccountLevel(accountId, "owner");
	const row = await findConnection(accountId);
	if (!row) return;
	await db.brokerConnections.find(row.id).update({
		apiKeySealed: null,
		apiSecretSealed: null,
		accessTokenSealed: null,
		tokenExpiresAt: null,
		consentId: null,
		consentStartedAt: null,
		consentByUserId: null,
		syncingSince: null,
		disconnectedAt: Date.now(),
	});
}

// ─── Syncing ────────────────────────────────────────────────────────────

/** [from, to] in windows of WINDOW_DAYS, oldest first. */
export function windows(
	from: string,
	to: string,
): { from: string; to: string }[] {
	const out: { from: string; to: string }[] = [];
	for (let start = from; start <= to; start = addDays(start, WINDOW_DAYS)) {
		const end = addDays(start, WINDOW_DAYS - 1);
		out.push({ from: start, to: end < to ? end : to });
	}
	return out;
}

const json = (value: unknown) => Buffer.from(JSON.stringify(value));
const part = (
	summary: Analysis["summary"],
	problem: string | null = null,
): SyncPart => ({
	added: problem ? 0 : summary.new,
	duplicates: summary.duplicate,
	questions: problem ? 0 : summary.questions,
	problem,
});

/** Put one analysed part in, unless it has a problem or nothing new. */
async function put(
	accountId: string,
	userId: string,
	kind: "tradebook" | "ledger" | "holdings",
	fileName: string,
	raw: unknown,
	analysis: Analysis,
	blocked: string | null,
): Promise<SyncPart> {
	if (blocked) return part(analysis.summary, blocked);
	if (analysis.summary.new === 0) return part(analysis.summary);
	const bytes = json(raw);
	const sha256 = sha256HexOfBytes(bytes);
	// The very same answer as one already in (a holdings list that did not change).
	if (
		await db.importBatches
			.where({ accountId, contentSha256: sha256, status: "applied" })
			.exists()
	)
		return {
			added: 0,
			duplicates: analysis.summary.total,
			questions: 0,
			problem: null,
		};
	await applyAnalysis({
		accountId,
		userId,
		fileName,
		bytes,
		sha256,
		kind,
		broker: "dhan",
		analysis,
	});
	return part(analysis.summary);
}

/** Several windows of one ledger, each already oldest-first, as one statement. */
function joinLedgers(
	parts: ParseResult<ZerodhaLedgerLine, ZerodhaLedgerMeta>[],
) {
	const rows: ZerodhaLedgerLine[] = [];
	const errors: ParseResult<ZerodhaLedgerLine, ZerodhaLedgerMeta>["errors"] =
		[];
	const nonEmpty = parts.filter((p) => p.rows.length > 0);
	for (const p of parts) {
		for (const e of p.errors) errors.push({ ...e, row: rows.length + e.row });
		for (const r of p.rows) rows.push({ ...r, row: rows.length + 1 });
	}
	const dates = rows.map((r) => r.postingDate).sort();
	return {
		rows,
		errors,
		meta: {
			openingBalance: nonEmpty[0]?.meta.openingBalance ?? null,
			closingBalance:
				nonEmpty[nonEmpty.length - 1]?.meta.closingBalance ?? null,
			postingDateSpan:
				dates.length > 0
					? { from: dates[0] as string, to: dates[dates.length - 1] as string }
					: null,
			voucherTypes: [...new Set(rows.map((r) => r.voucherType))],
		},
	};
}

function describe(result: Omit<SyncResult, "message" | "ok">): {
	ok: boolean;
	message: string;
} {
	const parts = [result.trades, result.ledger, result.holdings];
	const problems = parts
		.filter((p) => p?.problem)
		.map((p) => p?.problem as string);
	const added = (result.trades?.added ?? 0) + (result.ledger?.added ?? 0);
	const questions = parts.reduce((n, p) => n + (p?.questions ?? 0), 0);
	if (problems.length > 0) return { ok: false, message: problems.join(" ") };
	const bits = [
		added === 0
			? "Nothing new from Dhan."
			: `Brought in ${result.trades?.added ?? 0} trades and ${result.ledger?.added ?? 0} ledger lines from Dhan.`,
		result.holdings && result.holdings.added > 0 ? "Holdings updated." : "",
		questions > 0
			? `${questions} ${questions === 1 ? "question needs" : "questions need"} an answer.`
			: "",
	];
	return { ok: true, message: bits.filter(Boolean).join(" ") };
}

/**
 * Read Dhan and put in what is new. Needs edit on the account and a login
 * that has not run out. Holdings, trades and the ledger are applied
 * separately, each all-or-nothing; a part with a problem is left out and
 * said so, and the next sync tries it again from the same day.
 */
export async function syncDhan(
	input: { accountId: string; from?: string },
	actor: { id: string; name: string },
): Promise<SyncResult> {
	requireAccountLevel(input.accountId, "edit");
	const account = await dhanAccount(input.accountId);
	const row = await findConnection(input.accountId);
	const app = row && !row.disconnectedAt ? appOf(row) : null;
	if (!row || !app)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: "This account isn’t connected to Dhan.",
		});
	const accessToken = tokenOf(row);
	if (!accessToken)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message:
				"The Dhan login has run out. An owner of this account needs to log in to Dhan again.",
			data: { code: "dhan_login" },
		});

	// One sync at a time per account, across server instances.
	const now = Date.now();
	const claimed = await db.brokerConnections
		.where({ id: row.id })
		.where({
			OR: [
				{ syncingSince: null },
				{ syncingSince: { lt: new Date(now - SYNC_STALE_MS) } },
			],
		})
		.update({ syncingSince: now });
	if (claimed === 0)
		throw new ORPCError("CONFLICT", {
			status: 409,
			message: "A sync with Dhan is already running.",
		});

	const today = todayInIndia();
	const from = row.syncedThrough
		? addDays(row.syncedThrough, -OVERLAP_DAYS)
		: input.from && input.from >= DHAN_EARLIEST
			? input.from
			: account.openedAt && account.openedAt > DHAN_EARLIEST
				? account.openedAt
				: DHAN_EARLIEST;
	const clientId = app.clientId;
	let result: SyncResult;
	try {
		result = await readAndApply(
			input.accountId,
			actor.id,
			clientId,
			accessToken,
			from,
			today,
		);
	} catch (error) {
		if (!(error instanceof DhanError)) {
			await db.brokerConnections.find(row.id).update({ syncingSince: null });
			throw error;
		}
		result = {
			ok: false,
			message: error.login
				? "Dhan asked for a new login. An owner of this account needs to log in to Dhan again."
				: `Dhan didn’t answer properly: ${error.message}`,
			from,
			to: today,
			trades: null,
			ledger: null,
			holdings: null,
			skipped: {},
		};
		if (error.login)
			await db.brokerConnections
				.find(row.id)
				.update({ accessTokenSealed: null, tokenExpiresAt: null });
	}

	const complete =
		result.trades !== null &&
		result.ledger !== null &&
		!result.trades.problem &&
		!result.ledger.problem;
	await db.brokerConnections.find(row.id).update({
		syncingSince: null,
		lastSyncAt: Date.now(),
		lastSync: result,
		...(complete ? { syncedThrough: today } : {}),
	});
	const questions =
		(result.trades?.questions ?? 0) + (result.ledger?.questions ?? 0);
	notifyQuestions({ accountId: input.accountId, count: questions, by: actor });
	return result;
}

async function readAndApply(
	accountId: string,
	userId: string,
	clientId: string,
	accessToken: string,
	from: string,
	to: string,
): Promise<SyncResult> {
	const spans = windows(from, to);

	// Holdings first: they name each security id's trading symbol.
	const holdingsJson = await getHoldings(clientId, accessToken);
	const holdingsParsed = normaliseDhanHoldings(holdingsJson, to);
	const holdingsAnalysis = await analyzeHoldingRows(
		accountId,
		holdingsParsed,
		to,
	);
	const holdings = await put(
		accountId,
		userId,
		"holdings",
		`Dhan holdings ${to}.json`,
		{ endpoint: "/v2/holdings", asOf: to, holdings: holdingsJson },
		holdingsAnalysis,
		holdingsParsed.errors.length > 0
			? `Some of Dhan’s holdings couldn’t be read (${holdingsParsed.errors[0]?.message}).`
			: null,
	);

	const tradesJson = [];
	for (const span of spans)
		tradesJson.push(
			...(await getTrades(clientId, accessToken, span.from, span.to)),
		);
	const tradesParsed = normaliseDhanTrades(
		tradesJson,
		dhanSymbols(holdingsJson),
	);
	const tradesAnalysis = await analyzeTradebook(
		accountId,
		tradesParsed,
		"dhan",
	);
	const trades = await put(
		accountId,
		userId,
		"tradebook",
		`Dhan trades ${from} to ${to}.json`,
		{ endpoint: "/v2/trades", from, to, trades: tradesJson },
		tradesAnalysis,
		tradesParsed.errors.length > 0
			? `${tradesParsed.errors.length} of Dhan’s trades couldn’t be read (${tradesParsed.errors[0]?.message}), so no trades were added.`
			: null,
	);

	const ledgerJson = [];
	const ledgerParts = [];
	for (const span of spans) {
		const lines = await getLedger(clientId, accessToken, span.from, span.to);
		ledgerJson.push(...lines);
		ledgerParts.push(normaliseDhanLedger(lines));
	}
	const ledgerParsed = joinLedgers(ledgerParts);
	const ledgerAnalysis = await analyzeLedger(
		accountId,
		ledgerParsed,
		(line) => {
			const guess = classifyDhanLedgerLine(line);
			return {
				classification:
					guess.confidence === "high" ? guess.classification : null,
				rule: guess.rule,
			};
		},
	);
	const ledger = await put(
		accountId,
		userId,
		"ledger",
		`Dhan ledger ${from} to ${to}.json`,
		{ endpoint: "/v2/ledger", from, to, ledger: ledgerJson },
		ledgerAnalysis,
		ledgerParsed.rows.length > 0 && ledgerAnalysis.errors.length > 0
			? `Dhan’s ledger didn’t add up (${ledgerAnalysis.errors[0]?.message}), so no ledger lines were added.`
			: null,
	);

	const facts = {
		from,
		to,
		trades,
		ledger,
		holdings,
		skipped: tradesParsed.meta.skipped,
	};
	return { ...describe(facts), ...facts };
}

// ─── Scheduled work ─────────────────────────────────────────────────────

/** Run as the person whose login the token is, with exactly their access. */
async function asUser<T>(
	userId: string,
	work: (actor: { id: string; name: string }) => Promise<T>,
): Promise<T | null> {
	const user = await db.users
		.findOptional(userId)
		.select("id", "email", "name");
	if (!user) return null;
	const access = await loadAccess({ id: user.id, email: user.email ?? null });
	return requestContext.run(access, () =>
		work({ id: user.id, name: user.name ?? "Kosh" }),
	);
}

/** The evening sync: every Dhan account whose login is still good. */
export async function syncAllDhan(): Promise<number> {
	const rows = await db.brokerConnections
		.where({
			disconnectedAt: null,
			tokenExpiresAt: { gt: new Date(Date.now() + TOKEN_MARGIN_MS) },
		})
		.select("accountId", "loggedInByUserId");
	let done = 0;
	for (const row of rows) {
		if (!row.loggedInByUserId) continue;
		try {
			await asUser(row.loggedInByUserId, (actor) =>
				syncDhan({ accountId: row.accountId }, actor),
			);
			done++;
		} catch (error) {
			logger.warn(
				{ error, accountId: row.accountId },
				"Scheduled Dhan sync failed",
			);
		}
	}
	return done;
}

/**
 * Ask Dhan for another day on logins that run out within the next few
 * hours. If Dhan refuses (it documents renewal for Dhan Web tokens; API-key
 * tokens may not qualify), the login simply runs out and an owner logs in again.
 */
export async function renewDhanLogins(
	withinMs = 3 * 60 * 60 * 1000,
): Promise<number> {
	const now = Date.now();
	const rows = await db.brokerConnections.where({
		disconnectedAt: null,
		tokenExpiresAt: {
			gt: new Date(now + TOKEN_MARGIN_MS),
			lt: new Date(now + withinMs),
		},
	});
	let renewed = 0;
	for (const row of rows) {
		const token = tokenOf(row, now);
		if (!token || !row.clientId) continue;
		try {
			const next = await renewToken(row.clientId, token);
			if (next.clientId !== row.clientId) continue;
			await db.brokerConnections.find(row.id).update({
				accessTokenSealed: seal(next.accessToken),
				tokenExpiresAt: next.expiresAt,
			});
			renewed++;
		} catch (error) {
			logger.info(
				{
					accountId: row.accountId,
					error: error instanceof Error ? error.message : error,
				},
				"Dhan did not renew a login",
			);
		}
	}
	return renewed;
}
