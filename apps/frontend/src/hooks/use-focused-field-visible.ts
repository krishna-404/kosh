import { useEffect } from "react";

const TEXT_FIELDS =
	'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]';

/** Room kept clear above the field (a top bar) and below it (a sheet's pinned Continue or Save). */
const ROOM_ABOVE = 72;
const ROOM_BELOW = 104;

type Band = { top: number; bottom: number };

/**
 * How far to scroll so the field sits in the middle of the band the keyboard
 * leaves visible; 0 when it is already inside the band.
 */
export function scrollToShow(field: { top: number; bottom: number }, band: Band): number {
	if (field.top >= band.top && field.bottom <= band.bottom) return 0;
	const fieldMiddle = (field.top + field.bottom) / 2;
	const bandMiddle = (band.top + band.bottom) / 2;
	// A field taller than the band shows its top, where typing starts.
	if (field.bottom - field.top > band.bottom - band.top) return Math.round(field.top - band.top);
	return Math.round(fieldMiddle - bandMiddle);
}

/** The visible part of the page, the keyboard and the room kept for bars left out. */
function visibleBand(): Band {
	const visual = window.visualViewport;
	const top = (visual?.offsetTop ?? 0) + ROOM_ABOVE;
	const bottom = (visual ? visual.offsetTop + visual.height : window.innerHeight) - ROOM_BELOW;
	// A very short visible part (landscape with the keyboard up) keeps half the room each way.
	return bottom - top < 120 ? { top: top - ROOM_ABOVE / 2, bottom: bottom + ROOM_BELOW / 2 } : { top, bottom };
}

/** The nearest ancestor that scrolls vertically, else the page. */
function scrollerOf(element: HTMLElement): HTMLElement {
	for (let parent = element.parentElement; parent; parent = parent.parentElement) {
		const { overflowY } = getComputedStyle(parent);
		if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
	}
	return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

function show(field: HTMLElement) {
	if (document.activeElement !== field) return;
	const box = field.getBoundingClientRect();
	const delta = scrollToShow(box, visibleBand());
	if (delta === 0) return;
	const isReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
	scrollerOf(field).scrollBy({ top: delta, behavior: isReduced ? "auto" : "smooth" });
}

/**
 * The field being typed in sits above the keyboard as soon as it is focused,
 * not once typing starts (ported from MyPropInfo). Checked on focus, again as the
 * keyboard slides up (the visible part shrinks in steps), and once it
 * settles; on every page, sheets and full-screen forms alike. Touch screens
 * only: a desktop has no keyboard to hide behind.
 */
export function useFocusedFieldVisible() {
	useEffect(() => {
		const isTouch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
		if (!isTouch) return;
		let timers: number[] = [];
		const clear = () => {
			for (const timer of timers) window.clearTimeout(timer);
			timers = [];
		};
		const schedule = (field: HTMLElement, delays: number[]) => {
			clear();
			timers = delays.map((delay) => window.setTimeout(() => show(field), delay));
		};
		const focused = () => {
			const active = document.activeElement;
			return active instanceof HTMLElement && active.matches(TEXT_FIELDS) ? active : null;
		};

		const onFocusIn = () => {
			const field = focused();
			// Once at once for a keyboard already up, then after it has had time to open.
			if (field) schedule(field, [40, 320]);
		};
		const onViewportChange = () => {
			const field = focused();
			if (field) schedule(field, [90]);
		};

		document.addEventListener("focusin", onFocusIn);
		window.visualViewport?.addEventListener("resize", onViewportChange);
		window.addEventListener("resize", onViewportChange);
		return () => {
			clear();
			document.removeEventListener("focusin", onFocusIn);
			window.visualViewport?.removeEventListener("resize", onViewportChange);
			window.removeEventListener("resize", onViewportChange);
		};
	}, []);
}
