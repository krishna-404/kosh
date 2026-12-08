/**
 * Where Back goes. React Router numbers each entry of a tab's history
 * (`history.state.idx`); the shell writes down which page (pathname) it
 * showed at each number, kept for the tab's life in sessionStorage so a
 * reload keeps it. Back then skips the entries that only changed a tab, a
 * filter or an open dialog on the same page, and lands on the page before.
 * An entry the shell never showed (sign-in, another site) ends the search:
 * Back never leaves Kosh.
 */

const KEY = "kosh.trail";
let trail: Map<number, string> | null = null;

const read = (): Map<number, string> => {
	if (trail) return trail;
	trail = new Map();
	try {
		const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
		if (Array.isArray(parsed)) {
			const items: unknown[] = parsed;
			for (const item of items) {
				if (!Array.isArray(item)) continue;
				const pair: unknown[] = item;
				const [at, path] = pair;
				if (typeof at === "number" && typeof path === "string") trail.set(at, path);
			}
		}
	} catch {
		// A trail that cannot be read is no trail: Back falls back to the page's parent.
	}
	return trail;
};

/** This entry's number in the tab's history, as React Router keeps it; null outside it. */
export const entryIndex = (): number | null => {
	const state: unknown = window.history.state;
	if (typeof state !== "object" || state === null || !("idx" in state)) return null;
	return typeof state.idx === "number" ? state.idx : null;
};

/** The shell showed `pathname` at entry `at`. */
export const recordPage = (at: number, pathname: string): void => {
	const pages = read();
	if (pages.get(at) === pathname) return;
	pages.set(at, pathname);
	try {
		sessionStorage.setItem(KEY, JSON.stringify([...pages]));
	} catch {
		// Storage full or refused: Back still works until the next reload.
	}
};

/** The nearest earlier entry on another page of Kosh, or null when there is none. */
export const earlierPage = (pages: ReadonlyMap<number, string>, at: number, pathname: string): number | null => {
	for (let i = at - 1; i >= 0; i--) {
		const page = pages.get(i);
		if (page === undefined) return null;
		if (page !== pathname) return i;
	}
	return null;
};

/** The same, over this tab's trail. */
export const earlierPageHere = (at: number, pathname: string): number | null => earlierPage(read(), at, pathname);

