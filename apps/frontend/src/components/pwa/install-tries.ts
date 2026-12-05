import type { DeviceInstallTryInput, InstallBlocker } from "@connected-repo/zod-schemas/device/device.zod";
import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { getDeviceEnv } from "@frontend/lib/device/device-env";
import { fetchDeviceHere, refreshDeviceHere } from "@frontend/lib/device/use-device-here";
import { orpcFetch } from "@frontend/utils/orpc.client";

/**
 * Install tries, told to this device's record (
 * "track, especially for iOS, which users actually wanted to install but
 * couldn't, or were put off by the instructions"; per device),
 * so the console can list them by name; and to usage analytics as
 * `install_try`, by kind of device and step only. Signed out there is no
 * account to tell: the call fails and nothing is kept.
 */

type TryStep = Exclude<DeviceInstallTryInput["step"], "answered">;

const tell = (input: DeviceInstallTryInput) =>
	void orpcFetch.devices
		.recordInstallTry(input)
		.then(() => refreshDeviceHere())
		.catch(() => undefined);

/** `_context` (which guide, how it was opened) is for usage analytics, which Kosh does not keep yet. */
export const reportInstallTry = (
	step: TryStep,
	_context: { guide?: string; via?: "offer" | "tap" | "after" } = {},
) => {
	tell({ step });
};

export const reportInstallBlocker = (reason: InstallBlocker) => {
	tell({ step: "answered", reason });
};

/**
 * Whether the automatic install offer may show now: never
 * where the app is installed here (the server pairs an iPhone's Safari with
 * its Home Screen app, which the browser cannot see), and otherwise 48 hours
 * after it was last shown or closed on this device, every time; at most once
 * a visit. Unknown (signed out, offline): once a visit.
 */
export const mayOfferInstallNow = async (): Promise<boolean> => {
	if (useAsksStore.getState().shownThisVisit.install) return false;
	const here = await fetchDeviceHere();
	if (!here) return true;
	return !here.installedHere && here.installOfferDue;
};

/** Whether to ask "what happened?" on this iPhone now, from this device's own tries. */
export const mayAskInstallBlocker = async (): Promise<boolean> => {
	if (getDeviceEnv().platform !== "ios") return false;
	return (await fetchDeviceHere())?.askInstallBlocker === true;
};
