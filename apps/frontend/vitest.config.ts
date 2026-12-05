import path from "node:path";
import { defineConfig } from "vitest/config";

// Standalone vitest config (does NOT load vite.config.ts, which pulls in the
// PWA plugin + build-time env validation that unit tests don't need). Unit
// tests cover logic; those that need a DOM say `@vitest-environment jsdom`.
export default defineConfig({
	define: { __APP_BUILT_AT__: JSON.stringify("2026-01-01T00:00:00Z") },
	resolve: {
		alias: { "@frontend": path.resolve(import.meta.dirname, "src") },
	},
	test: {
		environment: "node",
		include: ["src/**/*.test.ts"],
		// e2e specs are Playwright, not vitest.
		exclude: ["e2e/**", "node_modules/**", "**/*.spec.ts"],
	},
});
