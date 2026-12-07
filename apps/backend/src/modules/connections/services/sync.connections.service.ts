import { db } from "@backend/db/db";
import type { Analysis } from "@backend/modules/imports/lib/analysis.imports";
import { sha256HexOfBytes } from "@backend/modules/imports/lib/hash.imports";
import { applyAnalysis } from "@backend/modules/imports/services/apply.imports.service";
import { analyzeHoldingRows } from "@backend/modules/imports/services/holdings.imports.service";
import { analyzeLedger } from "@backend/modules/imports/services/ledger.imports.service";
import { analyzeTradebook } from "@backend/modules/imports/services/tradebook.imports.service";
import {
	addDays,
	todayInIndia,
} from "@backend/modules/metrics/services/dates.metrics";
import { requireAccountLevel } from "@backend/modules/portfolio/services/access.portfolio.service";
import { notifyQuestions } from "@backend/modules/portfolio/services/notify.portfolio.service";
import { recordSource } from "@backend/modules/team/services/health.team.service";
import type {
	SyncPart,
	SyncResult,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { ORPCError } from "@orpc/server";
import {
	type BrokerConnector,
	BrokerError,
	type BrokerRead,
} from "../brokers/broker.connector";
import { progressRecorder } from "./progress.connections.service";
import {
	connectableAccount,
	requireApp,
	SYNC_STALE_MS,
	tokenOf,
} from "./store.connections.service";

// A sync, for any broker: read through the account's connector, then put
// each part through the statement pipeline — the answer kept verbatim as
// the batch's file, read into the same rows a downloaded statement gives,
// checked the same way (duplicates, the ledger's running balance) and
// applied all-or-nothing per part. So a sync shows in Statements and can be
// undone like an upload.

/** Each sync reads this far back over the last, for lines a broker posts late. */
const OVERLAP_DAYS = 7;

type Kind = "tradebook" | "ledger" | "holdings";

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
	connector: BrokerConnector,
	target: { accountId: string; userId: string },
	kind: Kind,
	read: { raw: unknown; fileName: string },
	analysis: Analysis,
	blocked: string | null,
	covers: { from: string; to: string },
): Promise<SyncPart> {
	if (blocked) return part(analysis.summary, blocked);
	if (analysis.summary.new === 0 && !analysis.evidence)
		return part(analysis.summary);
	const bytes = Buffer.from(JSON.stringify(read.raw));
	const sha256 = sha256HexOfBytes(bytes);
	// The very same answer as one already in (a holdings list that did not change).
	if (
		await db.importBatches
			.where({
				accountId: target.accountId,
				contentSha256: sha256,
				status: "applied",
			})
			.exists()
	)
		return {
			added: 0,
			duplicates: analysis.summary.total,
			questions: 0,
			problem: null,
		};
	await applyAnalysis({
		...target,
		fileName: read.fileName,
		bytes,
		sha256,
		kind,
		broker: connector.broker,
		analysis,
		// Every day the broker was asked for, lines or none.
		covers,
	});
	return part(analysis.summary);
}

/** Analyse and put in each part of a read. Holdings first, then trades, then the ledger. */
async function applyRead(
	connector: BrokerConnector,
	target: { accountId: string; userId: string },
	read: BrokerRead,
	range: { from: string; to: string },
) {
	const { accountId } = target;
	const to = range.to;
	const name = connector.name;

	const { holdings: h, trades: t, ledger: l } = read;
	const holdings = await put(
		connector,
		target,
		"holdings",
		h,
		await analyzeHoldingRows(accountId, h.parsed, to),
		h.parsed.errors.length > 0
			? `Some of ${name}’s holdings couldn’t be read (${h.parsed.errors[0]?.message}).`
			: null,
		{ from: to, to },
	);
	const trades = await put(
		connector,
		target,
		"tradebook",
		t,
		await analyzeTradebook(accountId, t.parsed, connector.broker),
		t.parsed.errors.length > 0
			? `${t.parsed.errors.length} of ${name}’s trades couldn’t be read (${t.parsed.errors[0]?.message}), so no trades were added.`
			: null,
		range,
	);
	const ledgerAnalysis = await analyzeLedger(
		accountId,
		l.parsed,
		connector.classifyLedger,
	);
	const ledger = await put(
		connector,
		target,
		"ledger",
		l,
		ledgerAnalysis,
		l.parsed.rows.length > 0 && ledgerAnalysis.errors.length > 0
			? `${name}’s ledger didn’t add up (${ledgerAnalysis.errors[0]?.message}), so no ledger lines were added.`
			: null,
		range,
	);
	return { trades, ledger, holdings, skipped: t.parsed.meta.skipped };
}

function describe(
	name: string,
	result: Omit<SyncResult, "message" | "ok">,
): { ok: boolean; message: string } {
	const parts = [result.trades, result.ledger, result.holdings];
	const problems = parts
		.filter((p) => p?.problem)
		.map((p) => p?.problem as string);
	const added = (result.trades?.added ?? 0) + (result.ledger?.added ?? 0);
	const questions = parts.reduce((n, p) => n + (p?.questions ?? 0), 0);
	if (problems.length > 0) return { ok: false, message: problems.join(" ") };
	const bits = [
		added === 0
			? `Nothing new from ${name}.`
			: `Brought in ${result.trades?.added ?? 0} trades and ${result.ledger?.added ?? 0} ledger lines from ${name}.`,
		result.holdings && result.holdings.added > 0 ? "Holdings updated." : "",
		questions > 0
			? `${questions} ${questions === 1 ? "question needs" : "questions need"} an answer.`
			: "",
	];
	return { ok: true, message: bits.filter(Boolean).join(" ") };
}

/** One sync at a time per account, across server instances. */
async function claim(connectionId: string, name: string): Promise<void> {
	const now = Date.now();
	const claimed = await db.brokerConnections
		.where({ id: connectionId })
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
			message: `A sync with ${name} is already running.`,
		});
}

/**
 * Read the broker and put in what is new. Needs edit on the account and a
 * login that has not run out. Holdings, trades and the ledger are applied
 * separately, each all-or-nothing; a part with a problem is left out and
 * said so, and the next sync tries it again from the same day.
 */
export async function syncAccount(
	input: { accountId: string; from?: string },
	actor: { id: string; name: string },
): Promise<SyncResult> {
	requireAccountLevel(input.accountId, "edit");
	const { account, connector } = await connectableAccount(input.accountId);
	const { row, app } = await requireApp(input.accountId, connector);
	const accessToken = tokenOf(row);
	if (!accessToken)
		throw new ORPCError("BAD_REQUEST", {
			status: 400,
			message: `The ${connector.name} login has run out. An owner of this account needs to log in to ${connector.name} again.`,
			data: { code: "broker_login" },
		});
	await claim(row.id, connector.name);

	const today = todayInIndia();
	const earliest = connector.earliest;
	const from = row.syncedThrough
		? addDays(row.syncedThrough, -OVERLAP_DAYS)
		: input.from && input.from >= earliest
			? input.from
			: account.openedAt && account.openedAt > earliest
				? account.openedAt
				: earliest;

	let result: SyncResult;
	try {
		const progress = progressRecorder(row.id, { from, to: today });
		const read = await connector.read(
			{ clientId: app.clientId, accessToken },
			{ from, to: today },
			progress.report,
		);
		await progress.saving();
		const facts = {
			from,
			to: today,
			...(await applyRead(
				connector,
				{ accountId: account.id, userId: actor.id },
				read,
				{ from, to: today },
			)),
		};
		// Kept as soon as the read is in: anything that fails after this must
		// not send the next sync back to the account's first day.
		if (
			facts.trades &&
			facts.ledger &&
			!facts.trades.problem &&
			!facts.ledger.problem
		)
			await db.brokerConnections.find(row.id).update({ syncedThrough: today });
		result = { ...describe(connector.name, facts), ...facts };
		await recordSource(`broker:${connector.name}`, []);
	} catch (error) {
		// A login that ran out is the person's to renew; anything else is the broker's API failing.
		if (!(error instanceof BrokerError && error.login))
			await recordSource(`broker:${connector.name}`, [
				error instanceof Error ? error.message : String(error),
			]);
		if (!(error instanceof BrokerError)) {
			await db.brokerConnections
				.find(row.id)
				.update({ syncingSince: null, syncProgress: null });
			throw error;
		}
		result = {
			ok: false,
			message: error.login
				? `${connector.name} asked for a new login. An owner of this account needs to log in to ${connector.name} again.`
				: `${connector.name} didn’t answer properly: ${error.message}`,
			from,
			to: today,
			trades: null,
			ledger: null,
			holdings: null,
			skipped: {},
		};
		// The login ended now: its owners are told (`tellEndedLogins`).
		if (error.login)
			await db.brokerConnections
				.find(row.id)
				.update({ accessTokenSealed: null, tokenExpiresAt: Date.now() });
	}

	await db.brokerConnections.find(row.id).update({
		syncingSince: null,
		syncProgress: null,
		lastSyncAt: Date.now(),
		lastSync: result,
	});
	const questions =
		(result.trades?.questions ?? 0) + (result.ledger?.questions ?? 0);
	notifyQuestions({ accountId: input.accountId, count: questions, by: actor });
	return result;
}
