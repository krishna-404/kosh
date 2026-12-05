import { overdueShims } from "@connected-repo/zod-schemas/device/app_build";
import { describe, expect, it } from "vitest";
import { COMPAT_SHIMS, MINIMUM_APP_BUILD } from "./compat.config";

describe("compat shims", () => {
	it("none is past its last day: remove it and raise MINIMUM_APP_BUILD", () => {
		expect(
			overdueShims(COMPAT_SHIMS, Date.now()).map((shim) => shim.what),
		).toEqual([]);
	});

	it("the minimum build, when set, is a readable time", () => {
		if (MINIMUM_APP_BUILD !== null)
			expect(Number.isNaN(Date.parse(MINIMUM_APP_BUILD))).toBe(false);
	});
});
