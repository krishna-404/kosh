import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { queryClient } from "@frontend/utils/queryClient";
import { authClient } from "./auth.client";
import { unbindPushAccount } from "./push.utils";

const LOGIN_PATH = "/auth/login";
/** Other tabs of this browser hear a sign-out here and follow it. */
const CHANNEL = "kosh-session";
const SIGNED_OUT = "signed-out";

const redirectToLogin = () => {
	if (typeof window !== "undefined") {
		// Replace, not push: Back after signing out must not show the signed-in page.
		window.location.replace(LOGIN_PATH);
	}
};

const channel = (): BroadcastChannel | null =>
	typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);

/**
 * Every other tab signed in here leaves for the sign-in page when one tab
 * signs out (ported from MyPropInfo's sign-out, with the tabs added): its
 * figures would otherwise stay on screen until its next call fails.
 * Called once at start.
 */
export function followSignOutInOtherTabs(): void {
	const listener = channel();
	if (!listener) return;
	listener.onmessage = (event: MessageEvent) => {
		if (event.data !== SIGNED_OUT || window.location.pathname.startsWith("/auth")) return;
		queryClient.clear();
		redirectToLogin();
	};
}

/**
 * Leave when the server has already ended every session (asking to delete
 * the login does): nothing is asked of the server, which would refuse.
 */
export const leaveSignedOut = async () => {
	useAsksStore.getState().reset();
	queryClient.clear();
	// The auth endpoint, not the app's: it clears the session cookie even
	// though the session itself is already gone.
	await authClient.signOut().catch(() => undefined);
	const announcer = channel();
	announcer?.postMessage(SIGNED_OUT);
	announcer?.close();
	redirectToLogin();
};

export const signout = async () => {
	// Unlink this device from the account before the session goes away — after
	// signOut() succeeds we've navigated away and the oRPC call would 401.
	// Failures are logged inside unbindPushAccount, never thrown, so a broken
	// push cleanup does not block signing out. Raced against a 2s ceiling so a
	// stuck backend can't strand the person on the button; the nightly
	// reconcile (reconcile_fcm_tokens cron) covers whatever leaked.
	await Promise.race([unbindPushAccount(), new Promise((resolve) => setTimeout(resolve, 2000))]);
	// The device keeps none of the account's figures or answers to the asks.
	useAsksStore.getState().reset();
	queryClient.clear();

	try {
		await authClient.signOut({
			fetchOptions: {
				onSuccess: redirectToLogin,
				onError: (ctx) => {
					console.error("Logout error:", ctx.error);
					redirectToLogin();
				},
			},
		});
	} catch (logoutError) {
		console.error("Failed to logout:", logoutError);
		redirectToLogin();
	} finally {
		const announcer = channel();
		announcer?.postMessage(SIGNED_OUT);
		announcer?.close();
	}
};
