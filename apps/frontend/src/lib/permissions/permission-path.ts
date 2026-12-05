/**
 * One path through the permissions maze (ported from MyPropInfo): the device,
 * the browser and whether the app is installed decide what is asked first, so
 * the person never has to work that out. The rule: where the feature needs the
 * installed app to work at all, the app is installed first; where the
 * browser's own permission is enough, the permission is asked first and the
 * install is offered after.
 */

/** What a person may be asked to allow. */
export type PermissionKind = "push";

/** What the ask does first on this device. */
type PermissionPath = "INSTALL_FIRST" | "ASK";

type Device = { isIOS: boolean; isStandalone: boolean };

/**
 * Notifications on an iPhone or iPad come only to the app on the Home Screen
 * (Safari has no Web Push), so there the app is installed first; elsewhere
 * the browser's own permission is enough.
 */
export function permissionPathFor(kind: PermissionKind, device: Device): PermissionPath {
	if (kind === "push" && device.isIOS && !device.isStandalone) return "INSTALL_FIRST";
	return "ASK";
}

/**
 * Whether to offer the app right after a permission was allowed in the browser:
 * not inside the app, not where it is installed here already, and only where
 * this browser has a way to install it.
 */
export function offersInstallAfter(device: Device & { installedHere: boolean; canInstall: boolean }): boolean {
	return !device.isStandalone && !device.installedHere && device.canInstall;
}

/** Where to allow a blocked permission (notifications): this device and browser only. */
export type BlockedHelpPlace =
	| "IPHONE_SAFARI"
	| "IPHONE_APP"
	| "IPHONE_OTHER_BROWSER"
	| "ANDROID_BROWSER"
	| "ANDROID_APP"
	| "MAC"
	| "COMPUTER";

export function blockedHelpPlaceFor(device: Device & { userAgent: string; isAndroid: boolean }): BlockedHelpPlace {
	const ua = device.userAgent;
	if (device.isIOS) {
		if (device.isStandalone) return "IPHONE_APP";
		return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) ? "IPHONE_OTHER_BROWSER" : "IPHONE_SAFARI";
	}
	if (device.isAndroid) return device.isStandalone ? "ANDROID_APP" : "ANDROID_BROWSER";
	return /Macintosh/.test(ua) ? "MAC" : "COMPUTER";
}
