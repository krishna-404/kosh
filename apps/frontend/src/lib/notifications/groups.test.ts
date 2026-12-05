import { NOTIFICATION_KINDS } from "@connected-repo/zod-schemas/notifications/notifications";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_GROUPS } from "./groups";

describe("the notification settings page", () => {
	it("lists every kind the server sends, once", () => {
		const listed = NOTIFICATION_GROUPS.flatMap((group) => group.kinds);
		expect([...listed].sort()).toEqual([...NOTIFICATION_KINDS].sort());
	});
});
