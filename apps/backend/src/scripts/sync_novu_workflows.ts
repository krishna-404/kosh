import { env } from "@backend/configs/env.config";
import { syncNovuBridge } from "@backend/novu/bridge_sync";

/**
 * Publishes the code-defined workflows in apps/backend/src/novu/ to the Novu
 * instance at NOVU_API_URL. Novu reads them from this backend's bridge at
 * `${VITE_API_URL}/api/novu`, so the backend must be running and reachable
 * from Novu at that address.
 *
 * The server does this by itself a few seconds after every start; this is
 * for doing it by hand. Usage: `yarn novu:sync`.
 */
const bridgeUrl = `${env.VITE_API_URL}/api/novu`;

if (!env.NOVU_SECRET_KEY || !env.NOVU_API_URL) {
	console.error("NOVU_SECRET_KEY and NOVU_API_URL must both be set.");
	process.exit(1);
}

console.info(`Syncing workflows from ${bridgeUrl} → ${env.NOVU_API_URL}`);

syncNovuBridge({
	apiUrl: env.NOVU_API_URL,
	bridgeUrl,
	secretKey: env.NOVU_SECRET_KEY,
})
	.then((result) => {
		console.info(`Novu sync done (${result.status}): ${result.body}`);
		process.exit(0);
	})
	.catch((err: unknown) => {
		console.error(err instanceof Error ? err.message : err);
		process.exit(1);
	});
