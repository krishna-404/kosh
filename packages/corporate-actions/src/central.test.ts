import { describe, expect, it } from "vitest";
import { readAnnouncement } from "./announcement.js";
import { costShares, eventsReaching, type HoldingEvent, holdingsAtStartOf } from "./holdings.js";
import {
	creditConfirms,
	creditFactor,
	holdingsConfirm,
	priceConfirms,
	sameShareLine,
} from "./verify.js";

// Announcement wording and prices are NSE's own, as published (public market data).

describe("reading NSE's feed", () => {
	const row = (subject: string, extra: Record<string, string> = {}) => ({
		symbol: "X",
		isin: "INE736A01011",
		exDate: "23-Aug-2024",
		recDate: "24-Aug-2024",
		subject,
		...extra,
	});

	it("keeps the ISIN, and reads splits, bonuses and consolidations as factors", () => {
		const [bonus] = readAnnouncement(row("Bonus 1:1"));
		expect(bonus).toMatchObject({
			isin: "INE736A01011",
			actionType: "bonus",
			quantityFactor: 2,
			confidence: "high",
			exDate: "2024-08-23",
		});
		const [split] = readAnnouncement(
			row("Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 5/- Per Share"),
		);
		expect(split).toMatchObject({ actionType: "split", quantityFactor: 2, confidence: "high" });
		const [consolidation] = readAnnouncement(
			row("Face Value Split (Sub-Division) - From Re 1/- Per Share To Rs 10/- Per Share"),
		);
		expect(consolidation).toMatchObject({ actionType: "consolidation", quantityFactor: 0.1 });
	});

	it("reads each part of a joined announcement, keeping 'per share' that the split cut off", () => {
		const parts = readAnnouncement(row("Dividend - Rs 19/ Special Dividend - Rs 3 Per Share"));
		expect(parts.map((p) => [p.actionType, p.amountPerShare, p.confidence])).toEqual([
			["dividend", "19", "high"],
			["dividend", "3", "high"],
		]);
	});

	it("takes a REIT's or InvIT's whole distribution per unit, with what it is made of", () => {
		const [d] = readAnnouncement(
			row(
				"Distribution - Rs 3.55 Per Unit Consisting Interest - Rs 2.9510 Per Unit/ Capital Repayment - Re 0.5621 Per Unit/ Other Income - Re 0.0369 Per Unit",
			),
		);
		expect(d).toMatchObject({ actionType: "dividend", amountPerShare: "3.55", confidence: "high" });
		expect(d?.parts).toEqual([
			{ kind: "interest", amountPerUnit: "2.9510" },
			{ kind: "capital", amountPerUnit: "0.5621" },
			{ kind: "other", amountPerUnit: "0.0369" },
		]);
	});

	it("reads a dividend whose words NSE ran together", () => {
		expect(
			readAnnouncement(row("Annual General Meetingdividend - Rs 2.5 Per Share")).map((a) => [
				a.actionType,
				a.amountPerShare,
				a.confidence,
			]),
		).toEqual([["dividend", "2.5", "high"]]);
		expect(readAnnouncement(row("Interimdividend - Re 0.50 Per Share"))[0]).toMatchObject({
			amountPerShare: "0.50",
			confidence: "high",
		});
		expect(readAnnouncement(row("Intdividend - Rs 160 Per Share"))[0]).toMatchObject({
			amountPerShare: "160",
		});
		expect(
			readAnnouncement(row("Annual General Meeting/Dividend - Rs 7 Per Sh/"))[0],
		).toMatchObject({ amountPerShare: "7", confidence: "high" });
	});

	it("reads a consolidation's face values as fewer shares", () => {
		const [c] = readAnnouncement(
			row("Consolidation Of Equity Shares From Re 1 Per Share To Rs 10 Per Share"),
		);
		expect(c).toMatchObject({
			actionType: "consolidation",
			quantityFactor: 0.1,
			confidence: "high",
		});
	});

	it("keeps a bonus paid in preference shares or debentures apart from the equity", () => {
		for (const subject of [
			"Scheme Of Arrangement - Bonus Ncrps 4:1",
			"Bonus Debentures 1:1",
			"Bonus Preference Shares 1:5",
		]) {
			const [b] = readAnnouncement(row(subject));
			expect(b).toMatchObject({ actionType: "bonus_other", quantityFactor: null });
		}
		expect(readAnnouncement(row("Bonus 1:1"))[0]?.actionType).toBe("bonus");
	});

	it("names what needs a reviewer, and leaves out meetings", () => {
		expect(readAnnouncement(row("Demerger"))[0]).toMatchObject({
			actionType: "demerger",
			confidence: "low",
			quantityFactor: null,
		});
		expect(readAnnouncement(row("Capital Reduction"))[0]).toMatchObject({
			actionType: "capital_reduction",
		});
		expect(readAnnouncement(row("Scheme Of Arrangement"))[0]).toMatchObject({
			actionType: "arrangement",
		});
		expect(readAnnouncement(row("Annual General Meeting"))).toEqual([]);
	});
});

describe("second sources", () => {
	it("the price file confirms a large factor, never a small one", () => {
		// CDSL, 1:1 bonus, ex 23 Aug 2024: ₹2,898.10 → ₹1,568.50.
		expect(priceConfirms(2, 2898.1, 1568.5)).toBe(true);
		// Persistent, ₹10 → ₹5 split, ex 28 Mar 2024: ₹8,099.65 → ₹3,984.55.
		expect(priceConfirms(2, 8099.65, 3984.55)).toBe(true);
		// The same day read as "no action" or as a ×10 split does not fit.
		expect(priceConfirms(10, 2898.1, 1568.5)).toBe(false);
		// An ordinary day never confirms anything.
		expect(priceConfirms(2, 2866.1, 2898.1)).toBe(false);
		// A 1:10 bonus moves the price no more than a busy day: the price cannot speak for it.
		expect(priceConfirms(1.1, 1000, 909)).toBe(false);
	});

	it("a broker's share credit confirms the factor it implies", () => {
		expect(creditFactor(36, 36)).toBe(2);
		expect(creditFactor(312, 1248)).toBe(5);
		expect(
			creditConfirms(2, "2024-08-23", { date: "2024-08-23", heldBefore: 36, quantity: 36 }),
		).toBe(true);
		// 3:2 on an odd holding: the fraction is paid in cash, the credit is a share short.
		expect(
			creditConfirms(2.5, "2024-08-23", { date: "2024-08-30", heldBefore: 3, quantity: 4 }),
		).toBe(true);
		expect(
			creditConfirms(2, "2024-08-23", { date: "2024-08-30", heldBefore: 36, quantity: 72 }),
		).toBe(false);
		expect(
			creditConfirms(2, "2024-08-23", { date: "2025-01-01", heldBefore: 36, quantity: 36 }),
		).toBe(false);
	});

	it("a holdings statement confirms only when it tells the two apart", () => {
		expect(holdingsConfirm(72, 36, 72)).toBe(true);
		expect(holdingsConfirm(72, 36, 36)).toBe(false);
		expect(holdingsConfirm(36.4, 36, 36)).toBe(false);
	});

	it("knows a face-value change's new ISIN", () => {
		expect(sameShareLine("INE262H01013", "INE262H01021")).toBe(true);
		expect(sameShareLine("INE262H01013", "INE262H01013")).toBe(false);
		expect(sameShareLine("INE262H01013", "INE736A01011")).toBe(false);
	});
});

describe("holdings through splits, mergers and demergers", () => {
	const split: HoldingEvent = {
		instrumentId: "A",
		date: "2024-03-28",
		factor: 2,
		counterpartId: null,
		keep: false,
		costFraction: 1,
	};
	const merger: HoldingEvent = {
		instrumentId: "A",
		date: "2025-01-10",
		factor: 11.5,
		counterpartId: "B",
		keep: false,
		costFraction: 1,
	};
	const demerger: HoldingEvent = {
		instrumentId: "B",
		date: "2025-06-01",
		factor: 0.5,
		counterpartId: "C",
		keep: true,
		costFraction: 0.3,
	};
	const trades = [
		{ instrumentId: "A", date: "2024-01-10", quantity: 10 },
		{ instrumentId: "A", date: "2024-03-28", quantity: 4 }, // on the ex-date: already in new terms
	];

	it("applies an event at the start of its day", () => {
		expect(holdingsAtStartOf(trades, [split], "2024-03-28").get("A")).toBe(20);
		expect(holdingsAtStartOf(trades, [split], "2024-03-29").get("A")).toBe(24);
	});

	it("moves a merged holding to the new company, and adds a demerged one", () => {
		const events = [split, merger, demerger];
		const after = holdingsAtStartOf(trades, events, "2025-07-01");
		expect(after.get("A")).toBeUndefined();
		expect(after.get("B")).toBe(24 * 11.5);
		expect(after.get("C")).toBe(24 * 11.5 * 0.5);
		expect(eventsReaching(["A"], events).map((e) => e.counterpartId)).toEqual([null, "B", "C"]);
	});

	it("carries what was paid to where the holding went", () => {
		const shares = costShares("A", "2024-01-10", [split, merger, demerger]);
		expect(shares.get("A")).toBeUndefined();
		expect(shares.get("B")).toBeCloseTo(0.7);
		expect(shares.get("C")).toBeCloseTo(0.3);
		// Bought after the merger: nothing to carry.
		expect([...costShares("B", "2025-02-01", [merger])]).toEqual([["B", 1]]);
	});
});
