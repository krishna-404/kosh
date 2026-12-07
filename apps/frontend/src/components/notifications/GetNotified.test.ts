import { withAllEmail } from "@connected-repo/zod-schemas/notifications/notifications";
import { describe, expect, it } from "vitest";
import { nextWay } from "./GetNotified";

describe("Get notified offers the next way a person lacks", () => {
	it("offers notifications on this device first", () => {
		expect(nextWay("off", {})).toBe("push");
		expect(nextWay("install_first", {})).toBe("push");
	});

	it("offers email once push is on, or where this device cannot have it", () => {
		// Every kind's email off, whichever kinds there are.
		const noEmail = withAllEmail({}, false);
		expect(nextWay("on", noEmail)).toBe("email_too");
		expect(nextWay("blocked", noEmail)).toBe("email");
		expect(nextWay("unsupported", noEmail)).toBe("email");
	});

	it("offers nothing when both reach the person", () => {
		expect(nextWay("on", {})).toBeNull();
		expect(nextWay("blocked", undefined)).toBeNull();
	});
});
