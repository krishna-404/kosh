import { buildInboxCredentials } from "@backend/modules/notifications/services/inbox_credentials.notifications.service";
import { describe, expect, it } from "vitest";

describe("buildInboxCredentials", () => {
	it("returns null when NOVU_SECRET_KEY is unset (test env)", () => {
		// .env.test intentionally omits NOVU_SECRET_KEY so the graceful-
		// degradation branch is the covered path here. HMAC determinism is
		// verified separately in a unit test that stubs env at module scope.
		expect(buildInboxCredentials("any-subscriber")).toBeNull();
	});
});

