// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const here = vi.fn();
vi.mock("@frontend/lib/device/use-device-here", () => ({ fetchDeviceHere: () => here(), refreshDeviceHere: async () => undefined }));
vi.mock("@frontend/lib/analytics/analytics", () => ({ track: () => undefined }));
vi.mock("@frontend/utils/orpc.client", () => ({ orpcFetch: { me: { profile: async () => ({ settings: {} }) }, devices: { recordInstallTry: async () => ({ ok: true }) } } }));

const { mayOfferInstallNow } = await import("./install-tries");
const { useAsksStore } = await import("@frontend/lib/asks/asks.store");

describe("the install offer on this device", () => {
	beforeEach(() => useAsksStore.getState().reset());

	it("never offers where the app is installed here, the server's pairing included", async () => {
		here.mockResolvedValue({ installedHere: true, installOfferDue: true });
		expect(await mayOfferInstallNow()).toBe(false);
	});

	it("offers on a device without the app once 48 hours have passed, at most once a visit", async () => {
		here.mockResolvedValue({ installedHere: false, installOfferDue: false });
		expect(await mayOfferInstallNow()).toBe(false);
		here.mockResolvedValue({ installedHere: false, installOfferDue: true });
		expect(await mayOfferInstallNow()).toBe(true);
		useAsksStore.getState().markShown("install");
		expect(await mayOfferInstallNow()).toBe(false);
	});

	it("offers once a visit when the device cannot be read", async () => {
		here.mockResolvedValue(null);
		expect(await mayOfferInstallNow()).toBe(true);
	});
});
