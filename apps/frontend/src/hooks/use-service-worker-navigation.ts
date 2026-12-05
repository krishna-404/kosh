import { NAVIGATE_MESSAGE } from "@frontend/utils/sw-navigate";
import { useEffect } from "react";
import { useNavigate } from "react-router";

/** Only the app's own paths are followed: "/x", never "//host" or a full address. */
const isInAppPath = (path: unknown): path is string =>
	typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");

/**
 * Shows the screen a notification tap asked for in the window already open
 * (ported from MyPropInfo), through the router: no reload, no second window.
 */
export function useServiceWorkerNavigation() {
	const navigate = useNavigate();
	useEffect(() => {
		const container = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
		if (!container) return;
		const onMessage = (event: MessageEvent) => {
			const data: unknown = event.data;
			if (typeof data !== "object" || data === null || !("type" in data) || data.type !== NAVIGATE_MESSAGE) return;
			const path = "path" in data ? data.path : null;
			if (isInAppPath(path)) navigate(path);
		};
		container.addEventListener("message", onMessage);
		return () => container.removeEventListener("message", onMessage);
	}, [navigate]);
}
