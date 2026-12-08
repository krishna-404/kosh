import { describe, expect, it } from "vitest";
import { visitOf } from "./scroll.key";

describe("one visit to a page", () => {
	it("keeps a tab changed on a page in its visit, and starts a new one for a page opened anew", () => {
		const seen = { visits: new Map<string, string>(), last: null };
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings", key: "a" })).toBe("a");
		// Holdings' Sold tab: the same page, a new entry.
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings", key: "b" })).toBe("a");
		// A script opened from it: left, then opened.
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings", key: "b" })).toBe("a");
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings/INE1", key: "c" })).toBe("c");
		// Back: Holdings' entry is known, so its visit (and its scroll) comes back.
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings/INE1", key: "c" })).toBe("c");
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings", key: "b" })).toBe("a");
		// The same script opened again later is a new visit, from the top.
		expect(visitOf(seen, { pathname: "https://gh.072103.xyz/holdings/INE1", key: "d" })).toBe("d");
	});
});
