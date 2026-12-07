import type { Moves, PeriodMoves } from "@connected-repo/zod-schemas/kosh/moves.zod";
import type { Sector, Sectors } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { describe, expect, it } from "vitest";
import { periodRows } from "../holdings/periods.utils";
import { groupBySector, indexGaps, periodGroups } from "./sector_groups.utils";

const script = (id: string, versusIndex: number | null) => ({
	instrumentId: id,
	symbol: id,
	name: id,
	value: "100.00",
	move: 0.01,
	versus: 0.01,
	since: null,
		change: null,
	sector: null,
	versusIndex,
});

const sector = (name: string | null, ids: string[], index: Sector["index"] = null): Sector => ({
	sector: name,
	value: "100.00",
	share: 0.5,
	move: 0.01,
	versus: 0.01,
	change: null,
	index,
	scripts: ids.map((id) => script(id, index ? 0.02 : null)),
	ahead: 1,
	behind: 0,
});

const sectors: Sectors = {
	scope: { kind: "everything", label: "Everything", accounts: 1 },
	baseline: { slug: "nifty50", name: "NIFTY 50" },
	period: "1m",
	from: "2026-11-06",
	to: "2026-12-04",
	baselineMove: 0.01,
	total: "400.00",
	sectors: [
		sector("Pharma", ["P1", "P2"], {
			instrumentId: "fund",
			name: "NIFTY PHARMA",
			through: "Some Nifty Pharma ETF",
			pricedThrough: "2026-12-04",
			move: 0.02,
			versus: -0.01,
		}),
		sector("Banks", ["B1"]),
		sector("Metals", ["M1"]),
	],
	unknown: sector(null, ["U1"]),
	empty: false,
};

describe("groupBySector", () => {
	it("puts rows under their sectors in the server's order, the ones in none last", () => {
		const rows = [{ instrumentId: "B1" }, { instrumentId: "asset:1" }, { instrumentId: "P2" }, { instrumentId: "U1" }, { instrumentId: "P1" }];
		const groups = groupBySector(rows, sectors);
		expect(groups.map((g) => [g.sector, g.rows.map((r) => r.instrumentId)])).toEqual([
			["Pharma", ["P2", "P1"]],
			["Banks", ["B1"]],
			// Metals: none of the rows is in it.
			[null, ["asset:1", "U1"]],
		]);
		expect(groups[0]?.figures?.index?.name).toBe("NIFTY PHARMA");
		expect(groups.at(-1)?.figures).toBeNull();
	});

	it("puts every row in none while the sectors load", () => {
		expect(groupBySector([{ instrumentId: "P1" }], undefined)).toEqual([
			{ sector: null, figures: null, rows: [{ instrumentId: "P1" }] },
		]);
	});
});

describe("indexGaps", () => {
	it("gives each script in a sector with an index its gap to it", () => {
		const gaps = indexGaps(sectors);
		expect(gaps.get("P1")).toEqual({ name: "NIFTY PHARMA", versus: 0.02 });
		expect(gaps.has("B1")).toBe(false);
	});
});

describe("periodGroups", () => {
	const period = (
		p: PeriodMoves["period"],
		from: string,
		scripts: [string, string | null, number][],
		bySector: [string | null, number][],
	): PeriodMoves => ({
		period: p,
		from,
		to: "2026-12-04",
		portfolio: { change: "0.00", move: null, versus: null },
		baseline: 0.01,
		scripts: scripts.map(([id, s, gap]) => ({ ...script(id, null), sector: s, versus: gap })),
		sectors: bySector.map(([s, versus]) => ({ sector: s, value: "100.00", move: versus, versus })),
		ahead: 0,
		behind: 0,
	});
	const moves: Moves = {
		scope: { kind: "everything", label: "Everything", accounts: 1 },
		baseline: { slug: "nifty50", name: "NIFTY 50" },
		empty: false,
		periods: [
			period("1m", "2026-11-06", [["P1", "Pharma", -0.02], ["B1", "Banks", 0.01], ["U1", null, 0.01]], [["Pharma", -0.02], ["Banks", 0.01], [null, 0.01]]),
			period("3m", "2026-09-07", [["P1", "Pharma", -0.03], ["B1", "Banks", 0.02], ["U1", null, 0.01]], [["Pharma", -0.03], ["Banks", 0.02], [null, 0.01]]),
			period("1y", "2025-12-05", [["P1", "Pharma", 0.1], ["B1", "Banks", 0.05], ["U1", null, 0.01]], [["Pharma", 0.1], ["Banks", 0.05], [null, 0.01]]),
		],
	};

	it("reads each sector's gaps with the scripts' rule, turning weaker first and no sector last", () => {
		const { columns, rows } = periodRows(moves);
		const groups = periodGroups(moves, columns, rows);
		expect(groups.map((g) => [g.sector, g.trend, g.rows.map((r) => r.instrumentId)])).toEqual([
			["Pharma", "turning", ["P1"]],
			["Banks", "ahead", ["B1"]],
			[null, "ahead", ["U1"]],
		]);
		expect(groups[0]?.gaps).toEqual({ "1m": -0.02, "3m": -0.03, "1y": 0.1 });
	});
});
