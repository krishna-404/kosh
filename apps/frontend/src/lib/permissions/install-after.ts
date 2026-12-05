import { reportInstallTry } from "@frontend/components/pwa/install-tries";
import { ASKS_COPY } from "@frontend/copy/asks.copy";
import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { getDeviceEnv } from "@frontend/lib/device/device-env";
import { fetchDeviceHere } from "@frontend/lib/device/use-device-here";
import { currentInstallGuide, requestInstall } from "@frontend/utils/install-prompt";
import { notify } from "@frontend/utils/notify";
import { offersInstallAfter, type PermissionKind } from "./permission-path";

/**
 * Right after a permission was allowed in the browser, the app is offered
 *: a toast that says the permission is on, with Install,
 * which opens the same install dialog or steps as the install offer. Not in
 * the app, not where it is installed here, at most once a visit (it counts as
 * this visit's install offer, and starts the device's 48 hours). Returns
 * whether it showed, so the caller confirms the permission itself otherwise.
 */
export async function offerInstallAfterGrant(kind: PermissionKind): Promise<boolean> {
	if (useAsksStore.getState().shownThisVisit.install) return false;
	const device = getDeviceEnv();
	const guide = currentInstallGuide();
	const here = await fetchDeviceHere();
	const isOffered = offersInstallAfter({
		isIOS: device.isIOS,
		isStandalone: device.isStandalone,
		installedHere: here?.installedHere ?? false,
		canInstall: guide !== "NONE",
	});
	if (!isOffered || useAsksStore.getState().shownThisVisit.install) return false;
	useAsksStore.getState().markShown("install");
	reportInstallTry("shown", { guide, via: "after" });
	notify({
		message: ASKS_COPY.installAfter[kind],
		actionLabel: ASKS_COPY.installAfter.action,
		// The install dialog (or the browser's own) reports its own steps from here.
		onAction: () => void requestInstall(),
		duration: 8000,
	});
	return true;
}
