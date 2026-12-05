import { registerSW } from "virtual:pwa-register";
import { followNewVersion, startUpdateChecks } from "@frontend/lib/app-update/app-update";

/**
 * Registers the service worker. Kosh is online-only: the worker exists for
 * installability, updates and push notifications; it holds no application data.
 */
export function initPWA() {
	registerSW({
		onRegistered(registration: ServiceWorkerRegistration | undefined) {
			// Look for new versions often and take a waiting one at a safe moment (lib/app-update).
			startUpdateChecks();
			// The strip at the top follows a new version as it downloads.
			if (registration) followNewVersion(registration);
		},
		onRegisterError(error: unknown) {
			console.error("[PWA] SW registration failed: ", error);
		},
	});
}
