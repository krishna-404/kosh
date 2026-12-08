/**
 * What the scroll position is kept under (React Router's
 * `<ScrollRestoration getKey>`): one visit to a page. A page opened anew
 * starts at the top; a tab, filter or dialog changed on it is the same visit
 * and leaves the scroll where it is; Back finds the page scrolled as it was
 * left. React Router asks for the page it leaves, then for the one it opens,
 * so a new entry on the same page as the last one asked about continues its
 * visit.
 */

interface Seen {
	/** Each history entry (React Router's `location.key`) → the visit it belongs to. */
	visits: Map<string, string>;
	last: { pathname: string; visit: string } | null;
}

/** The visit an entry belongs to, written into `seen`. */
export const visitOf = (seen: Seen, location: { pathname: string; key: string }): string => {
	const known = seen.visits.get(location.key);
	const visit = known ?? (seen.last?.pathname === location.pathname ? seen.last.visit : location.key);
	if (known === undefined) seen.visits.set(location.key, visit);
	seen.last = { pathname: location.pathname, visit };
	return visit;
};

const KEY = "kosh.visits";
let seen: Seen | null = null;

const read = (): Seen => {
	if (seen) return seen;
	seen = { visits: new Map(), last: null };
	try {
		const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
		if (Array.isArray(parsed)) {
			const items: unknown[] = parsed;
			for (const item of items) {
				if (!Array.isArray(item)) continue;
				const pair: unknown[] = item;
				const [entry, visit] = pair;
				if (typeof entry === "string" && typeof visit === "string") seen.visits.set(entry, visit);
			}
		}
	} catch {
		// Unreadable: each entry starts its own visit, as on a first load.
	}
	return seen;
};

/** The key for `<ScrollRestoration getKey>`, kept for the tab's life so a reload keeps it. */
export const scrollKey = (location: { pathname: string; key: string }): string => {
	const book = read();
	const before = book.visits.size;
	const visit = visitOf(book, location);
	if (book.visits.size !== before) {
		try {
			sessionStorage.setItem(KEY, JSON.stringify([...book.visits]));
		} catch {
			// Storage full or refused: scroll is still kept until the next reload.
		}
	}
	return visit;
};
