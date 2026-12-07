import "./otel.sdk";

import {
	createServer as createHttpServer,
	Server as HttpServer,
} from "node:http";
import { allowedOrigins } from "@backend/configs/allowed_origins.config";
import {
	env,
	isDev,
	isProd,
	isStaging,
	isTest,
} from "@backend/configs/env.config";
import { startBrokerSyncCron } from "@backend/cron_jobs/broker_sync.cron";
import { startMarketDataCron } from "@backend/cron_jobs/market_data.cron";
import { startPurgeDeletionsCron } from "@backend/cron_jobs/purge_deletions.cron";
import { startReconcileFcmTokensCron } from "@backend/cron_jobs/reconcile_fcm_tokens.cron";
import { startTeamDigestCron } from "@backend/cron_jobs/team_digest.cron";
import { underLock } from "@backend/cron_jobs/under_lock.cron";
import { startEventBus } from "@backend/events/events.utils";
import { classifyAgain } from "@backend/modules/imports/services/classify_again.imports.service";
import { sealOldStatements } from "@backend/modules/imports/services/seal_files.imports.service";
import { fillSectors } from "@backend/modules/imports/services/sectors.imports.service";
import { syncNovuBridge } from "@backend/novu/bridge_sync";
import { decideNovuSync, recordNovuSync } from "@backend/novu/sync_state";
import { captureBackendException } from "@backend/utils/backend-error-tracking.utils";
import { handleServerClose } from "@backend/utils/graceful_shutdown.utils";
import { logger } from "@backend/utils/logger.utils";
import type {
	NodeHttpRequest,
	NodeHttpResponse,
} from "@orpc/standard-server-node";
import { mainRequestDispatcher } from "./request_handlers/main.handler";

const CLASSIFY_AGAIN_LOCK_KEY = 823_401_101_007n;
const FILL_SECTORS_LOCK_KEY = 823_401_101_008n;

logger.info({ isDev, isProd, isStaging, isTest }, "Environment:");
logger.info(allowedOrigins, "Allowed Origins:");
logger.info(env.ALLOWED_ORIGINS, "ALLOWED_ORIGINS env:");

/**
 * Fire-and-forget Novu workflow sync — publishes code-defined workflows
 * (apps/backend/src/novu/workflows/*) to the Novu control plane so newly-added
 * workflows are available immediately after deploy without a separate
 * post-deploy step. Runs 8 s after listen so Traefik has time to route the
 * new container to the public bridge URL Novu will call back on.
 *
 * Only when it is needed (ported from mypropinfo; `novu/sync_state.ts`): when
 * the workflow code changed since the last successful sync, or Novu lacks one
 * of the workflows. A restart with unchanged code leaves Novu alone, so an
 * edit made in the Novu dashboard is overwritten only by a later code change.
 *
 * Non-blocking by design — the server is healthy immediately and sync happens
 * in the background. A sync failure is logged but never crashes the server;
 * subsequent user signups would still miss until the next boot retry, so the
 * error is worth alerting on.
 *
 * Skipped when NOVU_API_URL is unset (dev/CI without a real Novu instance).
 */
function syncNovuWorkflowsInBackground(): void {
	if (!env.NOVU_SECRET_KEY || !env.NOVU_API_URL) return;
	if (process.argv.includes("--smoke-test")) return;

	const bridgeUrl = `${env.VITE_API_URL}/api/novu`;
	const apiUrl = env.NOVU_API_URL;
	const secretKey = env.NOVU_SECRET_KEY;
	// Novu calls back on the public bridge URL, which reaches this container
	// only once the proxy routes to it — so the first try waits 8 s, and a
	// failed one is tried again a little later before giving up until the
	// next start.
	const delaysMs = [8_000, 30_000, 120_000];

	const attempt = async (n: number, fingerprint: string): Promise<void> => {
		logger.info(
			{ bridgeUrl, apiUrl, attempt: n + 1 },
			"Starting Novu workflow sync",
		);
		try {
			const result = await syncNovuBridge({ apiUrl, bridgeUrl, secretKey });
			logger.info({ status: result.status }, "Novu workflow sync completed");
			await recordNovuSync(fingerprint).catch((err: unknown) =>
				logger.error(
					{ err },
					"Novu sync done but not recorded; the next start syncs again",
				),
			);
		} catch (err) {
			const next = delaysMs[n + 1];
			if (next === undefined) {
				logger.error(
					{ err, bridgeUrl, apiUrl },
					"Novu workflow sync failed — new workflows will 422 until the next start",
				);
				return;
			}
			logger.warn(
				{ err, retryInMs: next },
				"Novu workflow sync failed; trying again",
			);
			setTimeout(() => void attempt(n + 1, fingerprint), next);
		}
	};
	setTimeout(async () => {
		const decision = await decideNovuSync().catch((err: unknown) => {
			logger.error({ err }, "Novu sync decision failed; not syncing");
			return null;
		});
		if (!decision) return;
		if (!decision.shouldSync) {
			logger.info({ reason: decision.reason }, "Novu workflow sync skipped");
			return;
		}
		logger.info({ reason: decision.reason }, "Novu workflow sync needed");
		await attempt(0, decision.fingerprint);
	}, delaysMs[0]);
}

try {
	const host = env.HOST ?? (isTest ? "127.0.0.1" : "0.0.0.0");

	const requestListener = (req: NodeHttpRequest, res: NodeHttpResponse) => {
		mainRequestDispatcher(req, res).catch((err) => {
			captureBackendException(err, {
				context: { url: req.url, method: req.method },
				tags: { handler: "request_listener" },
			});
			logger.error({ err }, "Critical dispatcher error");
		});
	};

	const server = createHttpServer(requestListener);

	if (server instanceof HttpServer) {
		server.keepAliveTimeout = 5000;
		server.headersTimeout = 6000;
	}

	server.listen(env.PORT, host, () => {
		if (process.send) {
			process.send("ready"); // Notify PM2/Coolify
		}
		logger.info(
			{ url: env.VITE_API_URL, host, port: env.PORT, secure: false },
			"Server running",
		);

		if (process.argv.includes("--smoke-test")) {
			logger.info("Smoke test passed, exiting...");
			process.exit(0);
		}
	});

	startEventBus();
	// The reconcile cron hits Novu's API on every user. Without the key it
	// would just burn CPU on its scan. Gate the boot on the key so
	// unconfigured environments (CI, first-time dev) stay quiet.
	if (env.NOVU_SECRET_KEY) {
		startReconcileFcmTokensCron();
		syncNovuWorkflowsInBackground();
	} else {
		logger.info("Novu not configured; reconcile cron skipped");
	}

	startMarketDataCron();
	startBrokerSyncCron();
	startPurgeDeletionsCron();
	startTeamDigestCron();
	// Lines asked about before a rule for them existed: counted now, by one server.
	void underLock(CLASSIFY_AGAIN_LOCK_KEY, "Ledger lines read again", () =>
		classifyAgain(),
	);
	// Shares still without a sector take the one a holdings statement in names.
	void underLock(
		FILL_SECTORS_LOCK_KEY,
		"Sectors from holdings statements",
		() => fillSectors(),
	);
	void sealOldStatements().catch((error) =>
		logger.error({ error }, "Could not seal old statements"),
	);

	handleServerClose(server);
} catch (err) {
	captureBackendException(err, {
		tags: { handler: "server_startup" },
	});
	logger.error("Server failed to start");
	logger.error(err);
	process.exit(1);
}
