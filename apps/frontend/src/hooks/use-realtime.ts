import { orpcFetch } from "@frontend/utils/orpc.client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** A stream that dropped is opened again after this long… */
export const RETRY_MS = 3_000;
/** …or this long once it keeps dropping (a proxy that will not hold it open). */
export const FALLBACK_RETRY_MS = 60_000;
/** A stream that lasted this long was healthy: its drop starts the count again. */
export const HEALTHY_MS = 20_000;
/** Changes that arrive together are read again once. */
const REFRESH_DEBOUNCE_MS = 400;

/** How long to wait before opening the stream again after `failures` quick drops in a row. */
export function retryDelay(failures: number): number {
	return failures >= 5 ? FALLBACK_RETRY_MS : RETRY_MS;
}

/**
 * Live updates (ported from MyPropInfo's `useRealtime`): one stream per
 * signed-in tab while it is in front. The server says only that something
 * this person can see changed — an upload on a shared account, new prices,
 * a share — and every figure on screen is read again. A stream that was
 * away (dropped, or the tab was behind) reads everything again on return,
 * as it may have missed news.
 */
export function useRealtime(userId: string | null): void {
	const queryClient = useQueryClient();

	useEffect(() => {
		if (!userId) return;
		let stopped = false;
		let controller: AbortController | null = null;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let refreshTimer: ReturnType<typeof setTimeout> | undefined;
		let failures = 0;
		let missedNews = false;

		const refreshSoon = () => {
			clearTimeout(refreshTimer);
			refreshTimer = setTimeout(() => void queryClient.invalidateQueries(), REFRESH_DEBOUNCE_MS);
		};

		const connect = async () => {
			if (stopped || controller || document.visibilityState === "hidden") return;
			clearTimeout(retryTimer);
			const mine = new AbortController();
			controller = mine;
			const openedAt = Date.now();
			if (missedNews) refreshSoon();
			missedNews = false;
			try {
				const stream = await orpcFetch.realtime.subscribe(undefined, { signal: mine.signal });
				for await (const event of stream) {
					if (event.type !== "ping") refreshSoon();
				}
			} catch {
				// Dropped: opened again below.
			}
			if (controller === mine) controller = null;
			missedNews = true;
			if (stopped || mine.signal.aborted) return;
			failures = Date.now() - openedAt >= HEALTHY_MS ? 0 : failures + 1;
			retryTimer = setTimeout(() => void connect(), retryDelay(failures));
		};

		const disconnect = () => {
			clearTimeout(retryTimer);
			controller?.abort();
			controller = null;
			missedNews = true;
		};

		const onVisibility = () => {
			if (document.visibilityState === "hidden") disconnect();
			else {
				failures = 0;
				void connect();
			}
		};
		const onOnline = () => {
			failures = 0;
			void connect();
		};

		void connect();
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("online", onOnline);
		return () => {
			stopped = true;
			disconnect();
			clearTimeout(refreshTimer);
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("online", onOnline);
		};
	}, [userId, queryClient]);
}
