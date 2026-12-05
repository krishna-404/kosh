// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.fn();
const device = vi.hoisted(() => ({ isIOS: true, isStandalone: false, platform: "ios" }));
const guide = vi.hoisted(() => ({ value: "IOS_SAFARI" }));
const shown = vi.fn();
vi.mock("@frontend/lib/device/use-device-here", () => ({ fetchDeviceHere: () => here() }));
vi.mock("@frontend/lib/device/device-env", () => ({ getDeviceEnv: () => device }));
vi.mock("@frontend/utils/install-prompt", () => ({ currentInstallGuide: () => guide.value, requestInstall: async () => "guide" }));
vi.mock("@frontend/components/pwa/install-tries", () => ({ reportInstallTry: (...args: unknown[]) => shown(...args) }));
vi.mock("@frontend/utils/orpc.client", () => ({ orpcFetch: { devices: { asks: async () => ({}) } } }));
const notified = vi.fn();
vi.mock("@frontend/utils/notify", () => ({ notify: (...args: unknown[]) => notified(...args) }));

const { offerInstallAfterGrant } = await import("./install-after");
const { useAsksStore } = await import("@frontend/lib/asks/asks.store");

describe("the app offered after a permission", () => {
	beforeEach(() => {
		useAsksStore.getState().reset();
		notified.mockReset();
		shown.mockReset();
		device.isStandalone = false;
		guide.value = "IOS_SAFARI";
	});

	it("offers the install once, right after notifications are allowed, with Install on the note", async () => {
		here.mockResolvedValue({ installedHere: false });
		guide.value = "NATIVE";
		expect(await offerInstallAfterGrant("push")).toBe(true);
		const [item] = notified.mock.calls[0] ?? [];
		expect(item?.message).toMatch(/^Notifications are on/);
		expect(item?.actionLabel).toBe("Install");
		expect(shown).toHaveBeenCalledWith("shown", { guide: "NATIVE", via: "after" });
		// Once a visit.
		expect(await offerInstallAfterGrant("push")).toBe(false);
	});

	it("stays quiet where the app is installed here, inside the app, or where nothing installs", async () => {
		here.mockResolvedValue({ installedHere: true });
		expect(await offerInstallAfterGrant("push")).toBe(false);
		here.mockResolvedValue({ installedHere: false });
		device.isStandalone = true;
		expect(await offerInstallAfterGrant("push")).toBe(false);
		device.isStandalone = false;
		guide.value = "NONE";
		expect(await offerInstallAfterGrant("push")).toBe(false);
		expect(notified).not.toHaveBeenCalled();
	});
});
