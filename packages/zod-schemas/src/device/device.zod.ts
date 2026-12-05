import { z } from "zod";
import { zString, zTimeEpoch } from "../zod_utils.js";
import { ASK_KINDS } from "./asks.js";
import { INSTALL_BLOCKERS, INSTALL_STEPS } from "./install_tries.js";

/**
 * The device in the person's hand: what the app reports about it, the install
 * tries on it, and what it may be offered. Ported from MyPropInfo (its plan
 * 042): one record per device per account, keyed by the device cookie.
 */

export const APP_PLATFORMS = ["ios", "android", "desktop"] as const;
export const appPlatformZod = z.enum(APP_PLATFORMS);
export type AppPlatform = z.infer<typeof appPlatformZod>;

export const devicePermissionZod = z.enum(["granted", "denied", "prompt", "unsupported"]);
export type DevicePermission = z.infer<typeof devicePermissionZod>;

export const installBlockerZod = z.enum(INSTALL_BLOCKERS);
export type InstallBlocker = z.infer<typeof installBlockerZod>;
export const installTryZod = z.object({
	firstShownAt: zTimeEpoch.optional(),
	lastShownAt: zTimeEpoch.optional(),
	shows: z.number().int().min(0).optional(),
	stepsAt: zTimeEpoch.optional(),
	picturesAt: zTimeEpoch.optional(),
	closedAt: zTimeEpoch.optional(),
	acceptedAt: zTimeEpoch.optional(),
	failedAt: zTimeEpoch.optional(),
	blocker: z.object({ reason: installBlockerZod, at: zTimeEpoch }).optional(),
});

/** Every field is optional: a report names only what it knows. */
export const deviceReportInputZod = z.object({
	/** iPadOS's Safari says it is a Mac; the app's own reading wins over the user agent's. */
	platform: appPlatformZod.optional(),
	/** This page is the installed app (Home Screen, Dock, Chrome's app window). */
	isStandalone: z.boolean().optional(),
	/** The browser knows the app is installed (Chrome's `appinstalled`, `getInstalledRelatedApps`). */
	isInstalled: z.boolean().optional(),
	/** The signature that pairs an iPhone's Safari with its Home Screen app: `"393x852@3"`. */
	screen: z
		.string()
		.regex(/^\d{2,5}x\d{2,5}@\d(\.\d{1,2})?$/)
		.optional(),
	timeZone: zString.max(64).optional(),
	language: zString.max(35).optional(),
	pushPermission: devicePermissionZod.optional(),
	/** Push is on here for this account: the device's push address. */
	fcmToken: zString.min(1).max(4096).optional(),
});
export type DeviceReportInput = z.infer<typeof deviceReportInputZod>;

/** One step of an install try on this device, or the answer to "what happened?". */
export const deviceInstallTryInputZod = z
	.object({
		step: z.enum([...INSTALL_STEPS, "answered"]),
		reason: installBlockerZod.optional(),
	})
	.refine((input) => (input.step === "answered") === (input.reason !== undefined), {
		message: "A reason goes with an answer, and only with an answer",
	});
export type DeviceInstallTryInput = z.infer<typeof deviceInstallTryInputZod>;

/** Push stopped on this device: switched off by the person, or signing out. */
export const devicePushOffInputZod = z.object({
	reason: z.enum(["switched_off", "signed_out"]),
	/** The address the app last used, for a device whose cookie went missing. */
	fcmToken: zString.min(1).max(4096).optional(),
});
export type DevicePushOffInput = z.infer<typeof devicePushOffInputZod>;

/**
 * What the device in the person's hand may be offered (`devices.here`): the
 * app installed here (an iPhone's Safari paired with its Home Screen app),
 * installed once and no longer counted, push on here for this account, and
 * this device's install tries. Null fields when no device is known.
 */
export const deviceHereZod = z.object({
	known: z.boolean(),
	platform: appPlatformZod.nullable(),
	browser: zString.nullable(),
	model: zString.nullable(),
	os: zString.nullable(),
	isStandalone: z.boolean(),
	installedHere: z.boolean(),
	probablyUninstalled: z.boolean(),
	pushHere: z.boolean(),
	pushPermission: devicePermissionZod.nullable(),
	installTries: installTryZod.nullable(),
	/** The automatic install offer may show here now (48 hours after it was last shown or closed). */
	installOfferDue: z.boolean(),
	/** Ask "what happened?" on this iPhone now. */
	askInstallBlocker: z.boolean(),
});
export type DeviceHere = z.infer<typeof deviceHereZod>;

/** One of the person's devices, for the profile's list. */
export const deviceListItemZod = z.object({
	id: zString,
	platform: appPlatformZod,
	browser: zString.nullable(),
	os: zString.nullable(),
	model: zString.nullable(),
	isStandalone: z.boolean(),
	isThisDevice: z.boolean(),
	installedHere: z.boolean(),
	pushHere: z.boolean(),
	lastSeenAt: zTimeEpoch,
});
export type DeviceListItem = z.infer<typeof deviceListItemZod>;

/** The device asks: "Not now" is the person's, on every device. */
export const askKindZod = z.enum(ASK_KINDS);
export const askOutcomeZod = z.enum(["snoozed", "granted", "denied", "pending_install"]);
export const askStateZod = z.object({
	snoozedUntil: zTimeEpoch.optional(),
	snoozes: z.number().int().min(0).optional(),
	grantedAt: zTimeEpoch.optional(),
	deniedAt: zTimeEpoch.optional(),
	pendingInstallSince: zTimeEpoch.optional(),
});
export const asksZod = z.partialRecord(askKindZod, askStateZod);
export const recordAskInputZod = z.object({ kind: askKindZod, outcome: askOutcomeZod });
