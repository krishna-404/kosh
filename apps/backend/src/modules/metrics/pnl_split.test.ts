import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import type { LotTrade } from "@connected-repo/corporate-actions/lots";
import { describe, expect, it } from "vitest";
import {
	addSplits,
	bySector,
	madeOf,
	otherOf,
	realisedIn,
	splitGain,
} from "./services/pnl.metrics";

// Profit and loss split three ways, on numbers checked by hand. The window
// runs from the close on 31 Dec 2024 to 31 Dec 2025.
//
//   ALPHA  100 held at the start, worth ₹12,000 (₹120). 10 bought 1 Mar for ₹1,300.
//          40 sold 1 Jun for ₹6,000: the oldest 40 cost ₹4,800 → ₹1,200 made.
//          70 sold 1 Sep for ₹9,800: the other 60 (₹7,200) and the 10 (₹1,300)
//          → ₹1,300 made. ₹2,500 in all. A sale after the window is not counted.
//   BETA   10 held at the start, worth ₹2,000; split 2:1 on 1 Feb; 20 sold 1 Apr
//          for ₹2,600 → ₹600. A split before the window is already in the 10.
//   DELTA  50 held, worth ₹5,000; 20 sold 1 Mar for ₹2,400 → ₹400; merged into
//          EPSI on 1 May, so counted under EPSI, as Holdings counts its money.
//   GAMMA  5 sold for ₹500 with nothing bought: all of it counts, cost unknown.

const w = { from: "2024-12-31", to: "2025-12-31" };
const trade = (
	instrumentId: string,
	date: string,
	side: "buy" | "sell",
	quantity: number,
	value: number,
): LotTrade => ({ instrumentId, date, side, quantity, value });
const split = (instrumentId: string, date: string): HoldingEvent => ({
	instrumentId,
	date,
	factor: 2,
	counterpartId: null,
	keep: false,
	costFraction: 0,
});

describe("profit and loss, split three ways", () => {
	const trades = [
		trade("ALPHA", "2024-06-01", "buy", 100, 10000),
		trade("BETA", "2024-06-01", "buy", 5, 900),
		trade("DELTA", "2024-06-01", "buy", 50, 4000),
		trade("ALPHA", "2025-03-01", "buy", 10, 1300),
		trade("DELTA", "2025-03-01", "sell", 20, 2400),
		trade("BETA", "2025-04-01", "sell", 20, 2600),
		trade("GAMMA", "2025-05-01", "sell", 5, 500),
		trade("ALPHA", "2025-06-01", "sell", 40, 6000),
		trade("ALPHA", "2025-09-01", "sell", 70, 9800),
	];
	const events: HoldingEvent[] = [
		split("BETA", "2024-12-15"),
		split("BETA", "2025-02-01"),
		{
			instrumentId: "DELTA",
			date: "2025-05-01",
			factor: 2,
			counterpartId: "EPSI",
			keep: false,
			costFraction: 1,
		},
	];
	const opening = [
		{ instrumentId: "ALPHA", quantity: 100, value: 12000 },
		{ instrumentId: "BETA", quantity: 10, value: 2000 },
		{ instrumentId: "DELTA", quantity: 50, value: 5000 },
	];

	it("takes the oldest shares first, at their value when the window starts", () => {
		const r = realisedIn(trades, events, opening, w);
		expect(r.get("ALPHA")?.amount).toBeCloseTo(2500, 6);
		expect(r.get("BETA")?.amount).toBeCloseTo(600, 6);
		expect(r.get("DELTA")).toBeUndefined();
		expect(r.get("EPSI")?.amount).toBeCloseTo(400, 6);
		expect(r.get("GAMMA")).toEqual({ amount: 500, unmatched: true });
		expect(r.get("ALPHA")?.unmatched).toBe(false);
	});

	it("leaves out sales after the window's end", () => {
		const r = realisedIn(
			[...trades, trade("ALPHA", "2026-02-01", "sell", 10, 99999)],
			events,
			opening,
			w,
		);
		expect(r.get("ALPHA")?.amount).toBeCloseTo(2500, 6);
	});

	it("puts the rest of a script's gain on what is still held", () => {
		// ALPHA: 0 left, sold for ₹15,800 against ₹13,300 in; ₹120 of dividends → gain ₹2,620.
		expect(splitGain(2620, 2500, 120)).toEqual({
			made: 2620,
			realised: 2500,
			dividends: 120,
			unrealised: 0,
		});
		// A script still held that fell: −₹700 in all, ₹300 made selling some.
		const s = splitGain(-700, 300, 50);
		expect(s.unrealised).toBe(-1050);
		expect(s.realised + s.unrealised + s.dividends).toBe(s.made);
	});

	it("adds up to the total made, saying what no part names", () => {
		const scripts = addSplits([
			splitGain(2620, 2500, 120),
			splitGain(-700, 300, 50),
		]);
		expect(scripts).toEqual({
			made: 1920,
			realised: 2800,
			unrealised: -1050,
			dividends: 170,
		});
		const made = madeOf({
			opening: 50000,
			closing: 52000,
			putIn: 1000,
			// ₹700 taken out, and ₹150 more moved to F&O's cash.
			takenOut: 850,
		});
		expect(made).toBe(1850);
		// 1,850 = 1,920 of scripts − 90 of charges − 40 of interest charged + 60 of something else.
		const other = otherOf(made, scripts, {
			interest: -40,
			charges: 90,
			fno: 0,
		});
		expect(other).toBe(60);
		expect(scripts.made - 90 - 40 + other).toBe(made);
	});

	it("adds scripts up by sector, the biggest loss first and no sector last", () => {
		const row = (sector: string | null, made: number) => ({
			sector,
			...splitGain(made, 0, 0),
		});
		const sectors = bySector([
			row("IT", 500),
			row(null, -2000),
			row("Banks", -300),
			row("IT", -900),
			row("FMCG", 100),
		]);
		expect(sectors.map((s) => [s.sector, s.made, s.scripts])).toEqual([
			["IT", -400, 2],
			["Banks", -300, 1],
			["FMCG", 100, 1],
			[null, -2000, 1],
		]);
	});
});
