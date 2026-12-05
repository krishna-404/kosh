import { usePwaInstallOrNull } from "@frontend/components/notifications/PwaInstallHost";
import { env } from "@frontend/configs/env.config";
import { ASKS_COPY } from "@frontend/copy/asks.copy";
import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { getDeviceEnv } from "@frontend/lib/device/device-env";
import { refreshDeviceHere, useDeviceHere } from "@frontend/lib/device/use-device-here";
import { offerInstallAfterGrant } from "@frontend/lib/permissions/install-after";
import { blockedHelpPlaceFor } from "@frontend/lib/permissions/permission-path";
import { notify } from "@frontend/utils/notify";
import {
	isPushEnabledOnThisDevice,
	promptAndRegisterPush,
	revokePushForUser,
} from "@frontend/utils/push.utils";
import { useState } from "react";

/**
 * Where push stands on the device in the person's hand, one answer for every
 * place that offers it (the ask, the profile):
 * - `on`: on here for this account.
 * - `off`: can be turned on with one tap.
 * - `blocked`: the browser refused; only its settings undo that (`blockedHelp`).
 * - `install_first`: an iPhone or iPad outside the app, where only the
 *   installed app gets notifications.
 * - `open_installed`: the same, where the app is already on this iPhone's
 *   Home Screen (`devices.here` pairs Safari with it): open it from there.
 * - `unsupported`: this browser can't, or push isn't configured.
 */
export type PushStanding = "on" | "off" | "blocked" | "install_first" | "open_installed" | "unsupported";

export const pushConfigured = () => Boolean(env.VITE_FIREBASE_VAPID_KEY && env.VITE_FIREBASE_API_KEY);

export function pushStandingHere(installedHere: boolean): PushStanding {
	if (!pushConfigured()) return "unsupported";
	const device = getDeviceEnv();
	if (device.needsInstallForPush) return installedHere ? "open_installed" : "install_first";
	if (typeof Notification === "undefined" || !device.canReceivePush) return "unsupported";
	if (Notification.permission === "denied") return "blocked";
	return isPushEnabledOnThisDevice() ? "on" : "off";
}

/** Where to allow notifications on this device and browser, once they are blocked. */
export const blockedHelpHere = (): string => {
	const device = getDeviceEnv();
	return ASKS_COPY.blockedHelp[
		blockedHelpPlaceFor({ ...device, userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent })
	];
};

/**
 * Turning push on and off here, with every edge on the way: offline, the
 * install that must come first on an iPhone (the ask then waits for the app
 * to be opened from the Home Screen: `pending_install`), a refusal in the
 * browser (quiet for a month, with where to undo it), and, once allowed in a
 * browser that can install the app, the install offered right after.
 */
export function usePushSwitch() {
	const here = useDeviceHere();
	const pwa = usePwaInstallOrNull();
	const [isPending, setIsPending] = useState(false);
	const standing = pushStandingHere(here.data?.installedHere ?? false);
	const record = useAsksStore((state) => state.record);

	const turnOn = async (): Promise<PushStanding> => {
		if (typeof navigator !== "undefined" && !navigator.onLine) {
			notify(ASKS_COPY.push.offline);
			return standing;
		}
		if (standing === "open_installed") {
			notify({ message: ASKS_COPY.push.openInstalled, duration: 8000 });
			return standing;
		}
		if (standing === "install_first") {
			void record("push", "pending_install");
			if (pwa) await pwa.install();
			return standing;
		}
		setIsPending(true);
		try {
			const result = await promptAndRegisterPush();
			if (result === "granted") {
				await record("push", "granted");
				void refreshDeviceHere();
				if (!(await offerInstallAfterGrant("push"))) notify(ASKS_COPY.push.on);
				return "on";
			}
			if (result === "denied") {
				void record("push", "denied");
				notify({ message: `${ASKS_COPY.push.blocked} ${blockedHelpHere()}`, duration: 10_000 });
				return "blocked";
			}
			notify(ASKS_COPY.push.unsupported);
			return "unsupported";
		} finally {
			setIsPending(false);
		}
	};

	const turnOff = async () => {
		setIsPending(true);
		try {
			await revokePushForUser({ stickyOptOut: true });
			notify(ASKS_COPY.push.off);
		} finally {
			setIsPending(false);
		}
	};

	return { standing, isPending, turnOn, turnOff };
}
