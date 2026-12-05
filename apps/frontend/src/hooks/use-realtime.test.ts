import { describe, expect, it } from "vitest";
import { FALLBACK_RETRY_MS, RETRY_MS, retryDelay } from "./use-realtime";

describe("retryDelay", () => {
	it("opens a dropped stream again soon", () => {
		expect(retryDelay(0)).toBe(RETRY_MS);
		expect(retryDelay(4)).toBe(RETRY_MS);
	});

	it("waits longer once the stream keeps dropping", () => {
		expect(retryDelay(5)).toBe(FALLBACK_RETRY_MS);
		expect(retryDelay(20)).toBe(FALLBACK_RETRY_MS);
	});
});
