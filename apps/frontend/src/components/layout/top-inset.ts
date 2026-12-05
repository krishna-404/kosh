import { useLayoutEffect } from "react";

/**
 * The height of the strip pinned above every page (the update banner), kept
 * as a CSS variable on the document: 0 when there is none. What else is
 * pinned to the top — the sidebar, the phone's app bar — sits below it, and
 * full-height frames take it off their height, so the strip pushes the app
 * down instead of covering it.
 */
const TOP_INSET_VAR = "--kosh-top-inset";
export const TOP_INSET = `var(${TOP_INSET_VAR}, 0px)`;

/** Keep the inset equal to this element's height while it is on screen. */
export function useTopInset(element: HTMLElement | null): void {
	useLayoutEffect(() => {
		if (!element) return;
		const root = document.documentElement;
		const measure = () => root.style.setProperty(TOP_INSET_VAR, `${element.offsetHeight}px`);
		measure();
		// Its words change (downloading → updating) and wrap differently on a phone.
		const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
		observer?.observe(element);
		return () => {
			observer?.disconnect();
			root.style.removeProperty(TOP_INSET_VAR);
		};
	}, [element]);
}
