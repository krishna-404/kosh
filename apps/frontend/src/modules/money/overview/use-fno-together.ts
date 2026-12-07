import { useCallback, useState } from "react";

/**
 * Whether this person asked to see shares and F&O added up. Off by default and
 * remembered on the device: it is a way of reading, not a setting worth an
 * account-wide choice.
 */
const KEY = "kosh.fnoTogether";

const read = (): boolean => {
	try {
		return localStorage.getItem(KEY) === "true";
	} catch {
		return false;
	}
};

export const useFnoTogether = (): [boolean, (on: boolean) => void] => {
	const [on, setOn] = useState(read);
	const set = useCallback((next: boolean) => {
		setOn(next);
		try {
			if (next) localStorage.setItem(KEY, "true");
			else localStorage.removeItem(KEY);
		} catch {
			// Storage can be blocked: the choice holds for this visit.
		}
	}, []);
	return [on, set];
};
