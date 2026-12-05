import { useEffect, useState } from "react";

/** How much of the bottom of the page the on-screen keyboard covers, in pixels. */
export function keyboardInsetOf(layoutHeight: number, visual: { height: number; offsetTop: number }) {
	return Math.max(0, Math.round(layoutHeight - visual.height - visual.offsetTop));
}

// Below this a change is browser chrome (an address bar sliding away), not a keyboard.
const MIN_KEYBOARD_PX = 80;

/**
 * Phones keep the page where it was and slide the keyboard over it, so anything
 * pinned to the bottom ends up underneath. The visual viewport is the part still
 * showing; the gap below it is the keyboard.
 */
export function useKeyboardInset() {
	const [inset, setInset] = useState(0);

	useEffect(() => {
		const visual = window.visualViewport;
		if (!visual) return;

		const update = () => {
			const next = keyboardInsetOf(window.innerHeight, visual);
			setInset(next >= MIN_KEYBOARD_PX ? next : 0);
		};
		update();
		visual.addEventListener("resize", update);
		visual.addEventListener("scroll", update);
		return () => {
			visual.removeEventListener("resize", update);
			visual.removeEventListener("scroll", update);
		};
	}, []);

	return inset;
}
