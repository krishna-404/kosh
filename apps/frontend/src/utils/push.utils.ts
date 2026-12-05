import { env } from "@frontend/configs/env.config";
import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { knownDeviceHere, refreshDeviceHere } from "@frontend/lib/device/use-device-here";
import { reportDevice } from "@frontend/lib/device/use-device-report";
import { orpcFetch } from "@frontend/utils/orpc.client";

/**
 * Push on this device, per account (ported from MyPropInfo). The push address
 * rides on the device report (`devices.report`): the server keeps it on this
 * device's row for this account, moves it off any other account that held
 * it, and tells Novu. Nothing about push is cached on the device except the
 * person's own "off here" choice.
 *
 * Firebase is fetched only when push is touched: it is not in the first
 * bundle, and a device that never allowed notifications never downloads it.
 */
const loadFirebase = async () => {
	const [{ firebaseApp }, messaging] = await Promise.all([
		import("@frontend/configs/firebase.config"),
		import("firebase/messaging"),
	]);
	return { firebaseApp, ...messaging };
};

// Push off in Profile, per account on this device: a person's choice never
// passes to the next account on a shared phone. Browser permission is
// separate from intent: notifications can be allowed for the origin while this
// person switched push off here, and syncPushIfGranted() must not fight that.
const optedOutKey = (userId: string) => `push.optedOut.${userId}`;
// What earlier builds kept on the device: the opt-out was the device's, and a
// cached address meant "push was on here". Read once, then forgotten.
const LEGACY_OPTED_OUT_KEY = "push.optedOut";
const LEGACY_TOKEN_KEYS = ["push.fcmToken", "push.fcmTokenRegisteredAt"];

/** The account push is working for on this device. Bound by the signed-in shell, cleared at sign-out. */
let account: { userId: string } | null = null;
/** Push turned on here in this visit, before `devices.here` says so. */
let isOnThisVisit = false;

const readFlag = (key: string) => {
	try {
		return localStorage.getItem(key) === "true";
	} catch {
		return false;
	}
};
const writeFlag = (key: string, isOn: boolean) => {
	try {
		if (isOn) localStorage.setItem(key, "true");
		else localStorage.removeItem(key);
	} catch {
		// Storage can be blocked: the choice holds for this visit's calls only.
	}
};

/** Whether an earlier build had push on here (it cached the address); forgets it either way. */
const takeLegacyPushOn = (): boolean => {
	try {
		const wasOn = localStorage.getItem("push.fcmToken") !== null;
		for (const key of LEGACY_TOKEN_KEYS) localStorage.removeItem(key);
		return wasOn;
	} catch {
		return false;
	}
};
let hadLegacyPush = false;

export function bindPushAccount(userId: string): void {
	account = { userId };
	// The old device-wide opt-out was almost surely this person's: it becomes theirs, once.
	if (readFlag(LEGACY_OPTED_OUT_KEY)) writeFlag(optedOutKey(userId), true);
	writeFlag(LEGACY_OPTED_OUT_KEY, false);
	if (takeLegacyPushOn()) hadLegacyPush = true;
}

const isOptedOut = () => (account ? readFlag(optedOutKey(account.userId)) : false);

/**
 * Every FCM/permission flow gates on the same set of preconditions. Bail
 * silently if Firebase isn't configured, the browser can't do FCM, or the
 * Notification API is missing (Chrome incognito on some platforms).
 */
async function pushSupported(): Promise<boolean> {
	if (!env.VITE_FIREBASE_VAPID_KEY) return false;
	if (typeof Notification === "undefined") return false;
	const { firebaseApp, isSupported } = await loadFirebase();
	if (!firebaseApp) return false;
	return isSupported();
}

/** The device's push address, handed to the device report; the server tells Novu when it is new. */
async function fetchTokenAndRegister(): Promise<string | null> {
	if (!env.VITE_FIREBASE_VAPID_KEY) return null;
	const { firebaseApp, getMessaging, getToken } = await loadFirebase();
	if (!firebaseApp) return null;
	const registration = await navigator.serviceWorker.ready;
	const token = await getToken(getMessaging(firebaseApp), {
		vapidKey: env.VITE_FIREBASE_VAPID_KEY,
		serviceWorkerRegistration: registration,
	});
	if (!token) return null;
	await reportDevice({ fcmToken: token, pushPermission: "granted" });
	isOnThisVisit = true;
	return token;
}

/**
 * Silent path — only registers if permission was ALREADY granted. Never
 * prompts: browsers permanently disable the prompt for the origin if a person
 * dismisses a badly timed one. The phone's yes is used only once this account
 * has said yes too: a person signing in on a phone someone else allowed is
 * asked in the app first. Push that was on here under an earlier build counts
 * as that yes.
 */
export async function syncPushIfGranted(): Promise<void> {
	try {
		if (!(await pushSupported())) return;
		if (Notification.permission !== "granted") return;
		if (!account || isOptedOut()) return;
		const asks = await useAsksStore.getState().ensureLoaded();
		if (!asks.push?.grantedAt) {
			if (!hadLegacyPush) return;
			await useAsksStore.getState().record("push", "granted");
		}
		await fetchTokenAndRegister();
	} catch (error) {
		console.warn("[push] syncPushIfGranted failed", error);
	}
}

export type PromptResult = "granted" | "denied" | "unsupported";

/**
 * User-gesture path — safe to call the browser's native permission modal.
 * MUST be called from a click/tap handler; browsers will silently deny
 * `Notification.requestPermission()` if it's not driven by user activation.
 */
export async function promptAndRegisterPush(): Promise<PromptResult> {
	try {
		if (!(await pushSupported())) return "unsupported";
		if (Notification.permission === "denied") return "denied";
		if (Notification.permission === "default") {
			const result = await Notification.requestPermission();
			if (result !== "granted") return "denied";
		}
		// Explicit opt-in clears this person's prior opt-out.
		if (account) writeFlag(optedOutKey(account.userId), false);
		await fetchTokenAndRegister();
		return "granted";
	} catch (error) {
		console.warn("[push] promptAndRegisterPush failed", error);
		return "denied";
	}
}

/**
 * Unlinks this device from the signed-in account: the server stops sending
 * this person's notifications here at once. The phone keeps its push address
 * and its permission, so the next account to sign in is linked again without
 * a prompt; deleting the address would gain nothing and could, on an iPhone,
 * leave the next account without push. With `stickyOptOut` (the Profile
 * switch) the person's choice is kept for them on this device. Failures are
 * logged, not thrown: sign-out never waits on push, and the next account's
 * registration takes the address off this one on the server anyway.
 */
export async function revokePushForUser(options?: { stickyOptOut?: boolean }): Promise<void> {
	try {
		if (options?.stickyOptOut && account) writeFlag(optedOutKey(account.userId), true);
		isOnThisVisit = false;
		await orpcFetch.devices.pushOff({
			reason: options?.stickyOptOut ? "switched_off" : "signed_out",
		});
		void refreshDeviceHere();
	} catch (error) {
		console.warn("[push] revokePushForUser failed", error);
	}
}

/** Sign-out: the device is no longer this person's to notify. */
export async function unbindPushAccount(): Promise<void> {
	await revokePushForUser();
	account = null;
	isOnThisVisit = false;
	hadLegacyPush = false;
	useAsksStore.getState().reset();
}

/**
 * Whether push is on here for this account: the browser still allows
 * notifications (they can be revoked in the site settings without telling
 * us), and push was turned on in this visit or the server last said so
 * (`devices.here`).
 */
export function isPushEnabledOnThisDevice(): boolean {
	if (typeof Notification === "undefined") return false;
	if (Notification.permission !== "granted") return false;
	return isOnThisVisit || knownDeviceHere()?.pushHere === true;
}
