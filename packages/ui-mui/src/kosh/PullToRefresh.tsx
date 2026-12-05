import Box from "@mui/material/Box";
import { keyframes } from "@mui/material/styles";
import { useEffect, useRef, useState } from "react";
import { IconRefresh } from "./icons";

/** How far the finger must pull, after damping, before letting go refreshes. */
export const PULL_TRIGGER_PX = 64;
const PULL_MAX_PX = 96;
/** Pulls feel heavy, as on iOS: the indicator travels about half as far as the finger. */
const DAMPING = 0.5;

/** How far the indicator has come for a finger that has pulled `dy` pixels. */
export const pullDistance = (dy: number) => Math.max(0, Math.min(PULL_MAX_PX, dy * DAMPING));

const spin = keyframes`
	to { transform: rotate(360deg); }
`;

/**
 * Pull down at the top of the page to refresh it (ported from MyPropInfo).
 * An installed app has no reload button and, on an iPhone, no pull of its
 * own: this draws one. A round arrow follows the finger, turns as it comes,
 * takes the accent once letting go will refresh, and spins while `onRefresh`
 * runs. Touch only; off where the browser already has its own (`enabled`).
 */
export function PullToRefresh({ enabled, onRefresh }: { enabled: boolean; onRefresh: () => Promise<unknown> }) {
	const [pull, setPull] = useState(0);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const refreshing = useRef(false);
	const onRefreshRef = useRef(onRefresh);
	onRefreshRef.current = onRefresh;

	useEffect(() => {
		if (!enabled) return;
		let startY: number | null = null;
		let distance = 0;
		const atTop = () => (document.scrollingElement?.scrollTop ?? window.scrollY) <= 0;

		const onStart = (event: TouchEvent) => {
			const touch = event.touches[0];
			// Not from inside an open sheet or dialog: those scroll on their own.
			const inOverlay = event.target instanceof Element && event.target.closest("[role='dialog'], [role='presentation']");
			startY =
				touch && !inOverlay && atTop() && !refreshing.current && event.touches.length === 1 ? touch.clientY : null;
			distance = 0;
		};
		const onMove = (event: TouchEvent) => {
			const touch = event.touches[0];
			if (startY === null || !touch) return;
			// Scrolled away from the top meanwhile: this is a scroll, not a pull.
			if (!atTop()) {
				startY = null;
				setPull(0);
				return;
			}
			distance = pullDistance(touch.clientY - startY);
			setPull(distance);
		};
		const onEnd = () => {
			if (startY === null) return;
			startY = null;
			if (distance < PULL_TRIGGER_PX) {
				setPull(0);
				return;
			}
			refreshing.current = true;
			setIsRefreshing(true);
			setPull(PULL_TRIGGER_PX * 0.75);
			void onRefreshRef
				.current()
				.catch(() => undefined)
				.finally(() => {
					refreshing.current = false;
					setIsRefreshing(false);
					setPull(0);
				});
		};

		document.addEventListener("touchstart", onStart, { passive: true });
		document.addEventListener("touchmove", onMove, { passive: true });
		document.addEventListener("touchend", onEnd);
		document.addEventListener("touchcancel", onEnd);
		return () => {
			document.removeEventListener("touchstart", onStart);
			document.removeEventListener("touchmove", onMove);
			document.removeEventListener("touchend", onEnd);
			document.removeEventListener("touchcancel", onEnd);
		};
	}, [enabled]);

	if (!(pull > 4 || isRefreshing)) return null;
	const isReady = pull >= PULL_TRIGGER_PX || isRefreshing;
	return (
		<Box
			role={isRefreshing ? "status" : undefined}
			aria-label={isRefreshing ? "Refreshing" : undefined}
			sx={{
				position: "fixed",
				top: "calc(env(safe-area-inset-top) + 56px)",
				left: "50%",
				zIndex: (theme) => theme.zIndex.appBar + 1,
				display: "grid",
				placeItems: "center",
				width: 40,
				height: 40,
				ml: "-20px",
				borderRadius: "50%",
				bgcolor: "background.paper",
				boxShadow: 3,
				color: isReady ? "primary.main" : "text.secondary",
				pointerEvents: "none",
				"& svg": isRefreshing ? { animation: `${spin} 800ms linear infinite` } : undefined,
				"@media (prefers-reduced-motion: reduce)": { "& svg": { animation: "none" } },
			}}
			style={{
				transform: `translateY(${Math.round(pull - 28)}px)`,
				opacity: Math.min(1, pull / 32),
				transition: isRefreshing || pull === 0 ? "transform 200ms ease-out, opacity 200ms" : "none",
			}}
		>
			<IconRefresh
				aria-hidden
				fontSize="small"
				style={isRefreshing ? undefined : { transform: `rotate(${Math.round(pull * 4)}deg)` }}
			/>
		</Box>
	);
}
