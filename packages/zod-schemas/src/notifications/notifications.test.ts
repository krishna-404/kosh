import { describe, expect, it } from "vitest";
import {
	anyEmailOn,
	channelsFor,
	DEFAULT_CHANNELS,
	isChannelOn,
	isSilent,
	notificationPreferencesZod,
	withAllEmail,
	withChannel,
} from "./notifications";

describe("which ways a message goes out", () => {
	it("emails a share by default only when there is no device to push to", () => {
		expect(channelsFor("access_shared", {}, true)).toEqual({ inApp: true, push: true, email: false });
		expect(channelsFor("access_shared", {}, false)).toEqual({ inApp: true, push: false, email: true });
		expect(channelsFor("access_shared", { access_shared: { email: true } }, true).email).toBe(true);
	});

	it("keeps a change to your own access and waiting questions in the app whatever is chosen", () => {
		const off = { inApp: false, push: false, email: false };
		expect(channelsFor("access_changed", { access_changed: off }, true).inApp).toBe(true);
		expect(channelsFor("questions_waiting", { questions_waiting: off }, true).inApp).toBe(true);
		expect(isSilent(channelsFor("statement_added", { statement_added: off }, true))).toBe(true);
	});

	it("is quiet by default: a push only for what needs you soon", () => {
		const pushed = Object.entries(DEFAULT_CHANNELS)
			.filter(([, channels]) => channels.push)
			.map(([kind]) => kind)
			.sort();
		// A team alert is for Kosh's superadmins only: a source or job has stopped.
		expect(pushed).toEqual(["access_changed", "access_shared", "questions_waiting", "team_alert"]);
	});

	it("lets any channel be turned on, but push still needs a device", () => {
		expect(channelsFor("upload_undone", { upload_undone: { push: true, email: true } }, true)).toEqual({
			inApp: true,
			push: true,
			email: true,
		});
		expect(channelsFor("upload_undone", { upload_undone: { push: true } }, false).push).toBe(false);
	});
});

describe("the settings switches", () => {
	it("never move a locked switch", () => {
		const prefs = withChannel({}, "questions_waiting", "inApp", false);
		expect(prefs).toEqual({});
		expect(isChannelOn(prefs, "questions_waiting", "inApp")).toBe(true);
	});

	it("turn every email on or off at once", () => {
		expect(anyEmailOn({})).toBe(true);
		const off = withAllEmail({}, false);
		expect(anyEmailOn(off)).toBe(false);
		expect(anyEmailOn(withAllEmail(off, true))).toBe(true);
	});

	it("accept only known kinds and channels", () => {
		expect(notificationPreferencesZod.safeParse({ access_shared: { push: false } }).success).toBe(true);
		expect(notificationPreferencesZod.safeParse({ nonsense: { push: false } }).success).toBe(false);
		expect(notificationPreferencesZod.safeParse({ access_shared: { sms: true } }).success).toBe(false);
	});
});
