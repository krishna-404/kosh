import type { BlockedHelpPlace } from "@frontend/lib/permissions/permission-path";

/**
 * The device asks, in one voice: push notifications and installing the app.
 * "Not now" always comes back after a while (3, 7, 14, then 30 days); a
 * refusal in the browser gets the settings steps instead.
 */
export const ASKS_COPY = {
	notNow: "Not now",
	push: {
		title: "Get notified",
		turnOn: "Turn on",
		why: "Know when a question is waiting for you or someone shares an account with you.",
		installFirst: "Install Kosh to get notifications on this iPhone.",
		installWhy:
			"iPhone sends notifications only to installed apps. Add Kosh to your Home Screen, open it from there, and turn notifications on.",
		installAction: "Install",
		// The app is on this iPhone's Home Screen already: no install to offer.
		openInstalled:
			"Notifications come to the Kosh app on your Home Screen. Open Kosh from there to turn them on.",
		on: "Notifications are on",
		off: "Notifications are off on this device",
		blocked: "Notifications are blocked for Kosh.",
		unsupported: "This browser can't show notifications. You'll still see them in the bell.",
		offline: "You're offline. Reconnect to change notifications.",
		failed: "Couldn't turn notifications on. Try again.",
	},
	/** Where to allow notifications once the browser has blocked them. */
	blockedHelp: {
		IPHONE_SAFARI: "On your iPhone: Settings › Notifications › Kosh, then allow notifications.",
		IPHONE_APP: "On your iPhone: Settings › Notifications › Kosh, then allow notifications.",
		IPHONE_OTHER_BROWSER: "Open Kosh in Safari and add it to your Home Screen to get notifications.",
		ANDROID_BROWSER: "Tap the icon left of the address, then Permissions › Notifications › Allow.",
		ANDROID_APP: "Long-press the Kosh icon › App info › Notifications, then allow them.",
		MAC: "Click the icon left of the address (or Safari › Settings › Websites › Notifications) and allow Kosh.",
		COMPUTER: "Click the icon left of the address, then allow Notifications for Kosh.",
	} satisfies Record<BlockedHelpPlace, string>,
	/**
	 * The app offered right after a permission was allowed in the browser: where
	 * the browser's permission is enough, the permission comes first and the
	 * install after. It says the permission is on, so it stands in for that
	 * confirmation.
	 */
	installAfter: {
		push: "Notifications are on. Install Kosh to open it in one tap from your home screen.",
		action: "Install",
	},
} as const;
