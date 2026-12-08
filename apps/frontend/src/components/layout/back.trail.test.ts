import { describe, expect, it } from "vitest";
import { earlierPage } from "./back.trail";

describe("where Back goes", () => {
	const pages = new Map([
		[0, "https://gh.072103.xyz/overview"],
		[1, "https://gh.072103.xyz/holdings"],
		[2, "https://gh.072103.xyz/holdings/INE1"],
		[3, "https://gh.072103.xyz/accounts/a1"],
		[4, "https://gh.072103.xyz/accounts/a1"],
		[5, "https://gh.072103.xyz/accounts/a1"],
	]);

	it("goes to the page before, past entries that only changed this one", () => {
		expect(earlierPage(pages, 5, "https://gh.072103.xyz/accounts/a1")).toBe(2);
		expect(earlierPage(pages, 2, "https://gh.072103.xyz/holdings/INE1")).toBe(1);
	});

	it("has nowhere to go at the first page, or past one the shell never showed", () => {
		expect(earlierPage(pages, 0, "https://gh.072103.xyz/overview")).toBeNull();
		expect(earlierPage(new Map([[1, "https://gh.072103.xyz/overview"]]), 1, "https://gh.072103.xyz/overview")).toBeNull();
		expect(earlierPage(new Map([[1, "https://gh.072103.xyz/holdings"]]), 2, "https://gh.072103.xyz/overview")).toBe(1);
		expect(earlierPage(new Map([[2, "https://gh.072103.xyz/holdings"]]), 4, "https://gh.072103.xyz/overview")).toBeNull();
	});
});

