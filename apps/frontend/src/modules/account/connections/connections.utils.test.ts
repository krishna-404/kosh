import type { SyncProgress } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { describe, expect, it } from "vitest";
import {
	connectionTag,
	creditCount,
	elapsedParts,
	isStalled,
	SYNC_STALL_MS,
	skippedCount,
	spanEnds,
	stepFraction,
	syncAdded,
	syncChecklist,
	syncPhase,
	tokenIdFrom,
	windowWords,
} from "./connections.utils";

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

const progress = (over: Partial<SyncProgress> = {}): SyncProgress => ({
	step: "trades",
	window: { from: "2024-04-01", to: "2024-06-29", index: 2, count: 8 },
	found: { holdings: 14, trades: 312, ledger: null },
	from: "2023-01-01",
	to: "2026-12-05",
	startedAt: 1_000_000,
	at: 1_060_000,
	...over,
});

describe("a sync as it runs", () => {
	it("shows progress while the server syncs, or while ours is out with nothing back", () => {
		expect(syncPhase({ syncing: true, lastSyncAt: 5 }, null)).toBe("running");
		expect(syncPhase({ syncing: true, lastSyncAt: 5 }, { before: 5 })).toBe("running");
		// Ours is out and the server hasn't said it started yet.
		expect(syncPhase({ syncing: false, lastSyncAt: 5 }, { before: 5 })).toBe("starting");
		expect(syncPhase({ syncing: false, lastSyncAt: null }, { before: null })).toBe("starting");
		// A new result is in before our answer arrives: show it, not "starting" again.
		expect(syncPhase({ syncing: false, lastSyncAt: 9 }, { before: 5 })).toBe("idle");
		expect(syncPhase({ syncing: false, lastSyncAt: 5 }, null)).toBe("idle");
	});

	it("marks each step done, under way or to come, with what it found", () => {
		expect(syncChecklist(progress())).toEqual([
			{ step: "holdings", state: "done", found: 14 },
			{ step: "trades", state: "now", found: 312 },
			{ step: "ledger", state: "to_come", found: null },
			{ step: "saving", state: "to_come", found: null },
		]);
		expect(
			syncChecklist(
				progress({ step: "saving", window: null, found: { holdings: 0, trades: 3, ledger: 40 } }),
			).map((i) => [i.state, i.found]),
		).toEqual([
			["done", 0],
			["done", 3],
			["done", 40],
			["now", null],
		]);
		expect(syncChecklist(null).every((i) => i.state === "to_come" && i.found === null)).toBe(true);
	});

	it("measures the step by windows read, only when there are several", () => {
		expect(stepFraction(progress())).toBe(1 / 8);
		expect(
			stepFraction(
				progress({ window: { from: "2024-01-01", to: "2024-03-30", index: 1, count: 8 } }),
			),
		).toBe(0);
		expect(
			stepFraction(
				progress({ window: { from: "2026-11-28", to: "2026-12-05", index: 1, count: 1 } }),
			),
		).toBeNull();
		expect(stepFraction(progress({ step: "holdings", window: null }))).toBeNull();
		expect(stepFraction(null)).toBeNull();
	});

	it("puts a window and the whole span in words", () => {
		expect(windowWords(progress())).toEqual({
			span: { from: "1 Apr", to: "29 Jun 2024", endsToday: false },
			place: { index: 2, count: 8 },
		});
		// Across a new year both ends keep their year; the last window runs to today.
		expect(spanEnds({ from: "2023-12-01", to: "2024-02-28" }, "2026-12-05")).toEqual({
			from: "1 Dec 2023",
			to: "28 Feb 2024",
			endsToday: false,
		});
		expect(spanEnds({ from: "2023-01-01", to: "2026-12-05" }, "2026-12-05")).toEqual({
			from: "1 Jan 2023",
			to: "5 Dec 2026",
			endsToday: true,
		});
		expect(spanEnds({ from: "2026-12-05", to: "2026-12-05" }, "2026-12-05")).toEqual({
			from: "5 Dec 2026",
			to: null,
			endsToday: true,
		});
		// One window: no "1 of 1".
		expect(
			windowWords(
				progress({ window: { from: "2026-11-28", to: "2026-12-05", index: 1, count: 1 } }),
			),
		).toEqual({
			span: { from: "28 Nov", to: "5 Dec 2026", endsToday: true },
			place: null,
		});
		expect(windowWords(progress({ step: "holdings", window: null }))).toBeNull();
	});

	it("counts the time taken and notices a sync that stopped moving", () => {
		expect(elapsedParts(0, 80_500)).toEqual({ hours: 0, minutes: 1, seconds: 20 });
		expect(elapsedParts(0, 3_905_000)).toEqual({ hours: 1, minutes: 5, seconds: 5 });
		// A phone clock behind the server's never shows a negative time.
		expect(elapsedParts(10_000, 4_000)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
		expect(isStalled(progress(), 1_060_000 + SYNC_STALL_MS)).toBe(false);
		expect(isStalled(progress(), 1_060_000 + SYNC_STALL_MS + 1)).toBe(true);
		expect(isStalled(null, Number.MAX_SAFE_INTEGER)).toBe(false);
	});
});
