import {
	type CompatShim,
	isBuildTooOld,
	overdueShims,
} from "@connected-repo/zod-schemas/device/app_build";
import { describe, expect, it } from "vitest";

describe("isBuildTooOld", () => {
	const minimum = "2026-11-17T19:47:39Z";

	it("refuses a build made before the minimum", () => {
		expect(isBuildTooOld("2026-11-17T17:35:07Z", minimum)).toBe(true);
	});

	it("serves the minimum itself and anything after", () => {
		expect(isBuildTooOld(minimum, minimum)).toBe(false);
		expect(isBuildTooOld("2026-11-19T07:00:00+05:30", minimum)).toBe(false);
	});

	it("never refuses when either side is missing or unreadable", () => {
		expect(isBuildTooOld(undefined, minimum)).toBe(false);
		expect(isBuildTooOld("", minimum)).toBe(false);
		expect(isBuildTooOld("yesterday", minimum)).toBe(false);
		expect(isBuildTooOld("2026-11-01T00:00:00Z", null)).toBe(false);
	});
});

describe("overdueShims", () => {
	const shim: CompatShim = {
		what: "a key",
		why: "a rename",
		where: ["somewhere"],
		removeAfter: "2026-12-03",
		minimumBuildAfter: "2026-11-17T19:47:39Z",
	};

	it("keeps a shim through the end of its last day in India", () => {
		expect(
			overdueShims([shim], Date.parse("2026-12-03T23:00:00+05:30")),
		).toEqual([]);
	});

	it("names it the day after", () => {
		expect(
			overdueShims([shim], Date.parse("2026-12-04T00:01:00+05:30")),
		).toEqual([shim]);
	});
});
