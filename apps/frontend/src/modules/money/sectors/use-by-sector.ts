import { useCallback, useState } from "react";

/** Remembered on this device, like the colour scheme: a way of looking, not a figure. */
const KEY = "kosh.holdings.bySector";

const stored = (): boolean => {
	try {
		return localStorage.getItem(KEY) === "1";
	} catch {
		// Storage can be blocked (private mode): one row per share.
		return false;
	}
};

/** Whether Holdings puts each share under its sector; off (one row per share) until chosen. */
export const useBySector = (): [boolean, (on: boolean) => void] => {
	const [on, setOn] = useState(stored);
	const set = useCallback((next: boolean) => {
		setOn(next);
		try {
			localStorage.setItem(KEY, next ? "1" : "0");
		} catch {
			// Not remembered; still applies until the page is left.
		}
	}, []);
	return [on, set];
};
