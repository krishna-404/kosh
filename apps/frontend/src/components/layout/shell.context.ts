import { createContext, useContext } from "react";

/**
 * Places in the shell's top bar that a page can fill. On a phone, the app
 * bar: the back button, the title and one action. On a computer only the
 * back button, at the left of the bar at the top of every page (`DeskBar`);
 * title and action are null there — the page header shows them itself.
 */
export interface ShellSlots {
	leading: HTMLElement | null;
	title: HTMLElement | null;
	action: HTMLElement | null;
}

export const ShellSlotsContext = createContext<ShellSlots>({
	leading: null,
	title: null,
	action: null,
});

export const useShellSlots = (): ShellSlots => useContext(ShellSlotsContext);
