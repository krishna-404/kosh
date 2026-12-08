import { useLocation, useNavigate } from "react-router";
import { earlierPageHere, entryIndex } from "./back.trail";

/**
 * What Back does on this page, or null when there is nowhere to go: to the
 * page this one was opened from in Kosh, as it was left (its tab, filter and
 * scroll); else, opened afresh, up to `parent`.
 */
export const useBack = (parent?: string): (() => void) | null => {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const at = entryIndex();
	const earlier = at === null ? null : earlierPageHere(at, pathname);
	if (at !== null && earlier !== null) return () => void navigate(earlier - at);
	if (parent !== undefined) return () => void navigate(parent);
	return null;
};
