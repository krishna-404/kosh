import type { InstallBlocker } from "@connected-repo/zod-schemas/device/device.zod";
import type { InstallGuide } from "@frontend/utils/install-prompt";

type Step = { id: string; text: string; strong: string; after?: string };

export const INSTALL_COPY = {
	title: "Put Kosh on your home screen",
	moveTitle: "Install Kosh from Chrome",
	appName: "Kosh",
	/** Beside the logo: what the app is, in two lines at most (the install dialog clips a third). */
	description: "Your family's investments, every account and broker, in one place.",
	/** The install dialog's line above its buttons (`<pwa-install>`'s install-description). */
	dialogLine: "Install it to open Kosh in one tap and get notified when something needs you.",
	/** On an iPhone or iPad, where only installed apps get notifications. */
	dialogLineIos: "Add it to your Home Screen to open it in one tap and get notifications.",
	/** In an app's own browser on an iPhone (Instagram, WhatsApp…), which cannot add to the Home Screen. */
	dialogLineIosInApp: "Open this page in Safari, then add it to your Home Screen.",
	/** On a Mac, where the app goes in the Dock. */
	dialogLineMac: "Add it to your Dock to open Kosh in one click.",
	install: "Install App",
	gotIt: "Got it",
	notNow: "Not now",
	copyLink: "Copy link",
	openInChrome: "Open in Chrome",
	linkCopied: "Link copied. Paste it in Safari or Chrome.",
	failed: "Couldn't open the install dialog. Try your browser's menu.",
	installing: "Installing Kosh…",
	installed: "Installed. Open Kosh from your home screen.",
	features: [
		"Opens like an app: your money one tap away.",
		"Its own window and icon, no browser bars.",
		"Tells you when a question is waiting or something is shared with you.",
	],
	intro: {
		NATIVE: "",
		IOS_SAFARI: "Add it to your Home Screen in three taps:",
		IOS_OTHER_BROWSER: "Add it to your Home Screen in three taps:",
		IOS_IN_APP: "Open the page in Safari to add the app:",
		MAC_SAFARI: "Add it to your Dock in two clicks:",
		IN_APP_BROWSER: "Open the link in your phone's browser to install the app:",
		USE_CHROME: "Install it from Chrome so notifications work.",
		REINSTALL_IN_CHROME:
			"For notifications, install it again from Chrome:",
		ANDROID_MENU: "Install it from your browser's menu:",
		DESKTOP_MENU: "Install it from your browser:",
		NONE: "",
	} satisfies Record<InstallGuide, string>,
	steps: {
		NATIVE: [],
		IOS_SAFARI: [
			{ id: "share", text: "Tap", strong: "Share", after: "(the square with an arrow, at the bottom)." },
			{ id: "add", text: "Scroll and tap", strong: "Add to Home Screen." },
			{ id: "confirm", text: "Tap", strong: "Add", after: "at the top right." },
		],
		IOS_OTHER_BROWSER: [
			{ id: "share", text: "Tap", strong: "Share", after: "in the address bar." },
			{ id: "add", text: "Tap", strong: "Add to Home Screen." },
			{ id: "confirm", text: "Tap", strong: "Add." },
		],
		IOS_IN_APP: [
			{ id: "menu", text: "Tap the", strong: "⋯ menu", after: "of this screen." },
			{ id: "open", text: "Choose", strong: "Open in Safari." },
			{ id: "again", text: "In Safari, tap", strong: "Share", after: "then Add to Home Screen." },
		],
		MAC_SAFARI: [
			{ id: "file", text: "Click", strong: "File", after: "in the menu bar," },
			{ id: "dock", text: "then", strong: "Add to Dock." },
		],
		IN_APP_BROWSER: [
			{ id: "menu", text: "Tap the", strong: "⋯ menu", after: "of this screen." },
			{ id: "open", text: "Choose", strong: "Open in browser", after: "(Safari or Chrome)." },
			{ id: "again", text: "Tap", strong: "Install", after: "in your profile there." },
		],
		USE_CHROME: [
			{ id: "open", text: "Tap", strong: "Open in Chrome", after: "below." },
			{ id: "install", text: "In Chrome, tap", strong: "Install", after: "when it offers, or ⋮ then Install app." },
		],
		REINSTALL_IN_CHROME: [
			{ id: "open", text: "Tap", strong: "Open in Chrome", after: "below." },
			{ id: "install", text: "In Chrome, tap", strong: "Install", after: "when it offers, or ⋮ then Install app." },
			{ id: "remove", text: "Then remove this one:", strong: "long-press its icon", after: "and choose Uninstall." },
		],
		ANDROID_MENU: [
			{ id: "menu", text: "Tap the", strong: "⋮ menu", after: "at the top right." },
			{ id: "install", text: "Tap", strong: "Install app", after: "or Add to Home screen." },
			{ id: "confirm", text: "Tap", strong: "Install." },
		],
		DESKTOP_MENU: [
			{ id: "icon", text: "Click the", strong: "install icon", after: "at the right end of the address bar," },
			{ id: "menu", text: "or open the browser menu and choose", strong: "Install Kosh." },
		],
		NONE: [],
	} satisfies Record<InstallGuide, Step[]>,
	/**
	 * Asked once, on an iPhone, of someone who opened the Add to Home Screen steps an hour or more
	 * ago and has not opened the app from the Home Screen since: who wanted to install but couldn't,
	 * or was put off by the steps.
	 */
	blocker: {
		title: "Adding Kosh to your Home Screen",
		question: "You opened the steps last time. What happened?",
		show: "Show me the steps again",
		thanks: "Thank you. That helps us make it easier.",
		close: "Close",
		reasons: [
			{ value: "added", label: "I added it" },
			{ value: "couldnt_find", label: "I couldn't find the buttons" },
			{ value: "too_many_steps", label: "Too many steps" },
			{ value: "prefer_browser", label: "I'd rather use it in Safari" },
			{ value: "later", label: "I'll do it later" },
		] satisfies { value: InstallBlocker; label: string }[],
	},
};

/** A new version on its way: a strip at the top while it downloads and goes in. */
export const UPDATE_COPY = {
	downloading: "A new version of Kosh is downloading…",
	ready: "A new version of Kosh is ready.",
	update: "Update",
	updating: "Updating…",
} as const;
