import { describe, expect, it } from "vitest";
import { connectionTag, creditCount, skippedCount, syncAdded, tokenIdFrom } from "./connections.utils";

const part = (added: number) => ({ added, duplicates: 0, questions: 0, problem: null });

describe("Dhan connection words", () => {
	it("tags syncing first, then the login", () => {
		expect(connectionTag({ state: "connected", syncing: true })).toBe("syncing");
		expect(connectionTag({ state: "connected", syncing: false })).toBe("connected");
		expect(connectionTag({ state: "needs_login", syncing: false })).toBe("needs_login");
		expect(connectionTag({ state: "not_set_up", syncing: false })).toBeNull();
	});

	it("counts what was left out and what was added", () => {
		expect(skippedCount(null)).toBe(0);
		expect(skippedCount({ skipped: { NSE_FNO: 2, MCX_COMM: 1 } })).toBe(3);
		// Share credits are counted apart: they aren't futures or commodities.
		expect(skippedCount({ skipped: { NSE_FNO: 2, SHARE_CREDIT: 5 } })).toBe(2);
		expect(creditCount({ skipped: { NSE_FNO: 2, SHARE_CREDIT: 5 } })).toBe(5);
		expect(creditCount(null)).toBe(0);
		const result = {
			ok: true,
			message: "",
			from: null,
			to: null,
			trades: part(2),
			ledger: part(4),
			holdings: null,
			skipped: {},
		};
		expect(syncAdded(result)).toBe(6);
	});

	it("reads the tokenId Dhan sends back", () => {
		expect(tokenIdFrom("?tokenId=b7e2d9a4")).toBe("b7e2d9a4");
		expect(tokenIdFrom("?tokenid=x1")).toBe("x1");
		expect(tokenIdFrom("?tokenId=")).toBeNull();
		expect(tokenIdFrom("")).toBeNull();
	});
});
