import { describe, expect, it } from "vitest";
import { nextSort, nextSorts, sortBy, sortByMany } from "./sort.utils";

describe("sortBy", () => {
	const rows = [
		{ name: "a", n: 2 },
		{ name: "b", n: null },
		{ name: "c", n: 5 },
		{ name: "d", n: 2 },
	];
	const figure = (row: (typeof rows)[number]) => row.n;
	const tie = (x: { name: string }, y: { name: string }) => x.name.localeCompare(y.name);

	it("puts the largest first, then turns round; no figure last either way", () => {
		expect(sortBy(rows, "desc", figure, tie).map((r) => r.name)).toEqual(["c", "a", "d", "b"]);
		expect(sortBy(rows, "asc", figure, tie).map((r) => r.name)).toEqual(["a", "d", "c", "b"]);
	});

	it("turns a column round when it is chosen again", () => {
		expect(nextSort({ key: "kept", dir: "desc" }, "kept")).toEqual({ key: "kept", dir: "asc" });
		expect(nextSort({ key: "kept", dir: "asc" }, "held")).toEqual({ key: "held", dir: "desc" });
	});

	it("sorts by a second column where the first ties", () => {
		const both = sortByMany(
			rows,
			[
				{ key: "n", dir: "desc" },
				{ key: "name", dir: "desc" },
			],
			(row, key) => (key === "n" ? row.n : row.name.charCodeAt(0)),
			tie,
		);
		expect(both.map((r) => r.name)).toEqual(["c", "d", "a", "b"]);
	});
});

describe("nextSorts", () => {
	const one = [{ key: "a", dir: "desc" }] as const;

	it("a plain click sorts by that column alone, turning it round when it already is", () => {
		expect(nextSorts(one, "a", false)).toEqual([{ key: "a", dir: "asc" }]);
		expect(nextSorts(one, "b", false)).toEqual([{ key: "b", dir: "desc" }]);
		expect(
			nextSorts(
				[
					{ key: "a", dir: "desc" },
					{ key: "b", dir: "desc" },
				],
				"a",
				false,
			),
		).toEqual([{ key: "a", dir: "desc" }]);
	});

	it("a shift-click adds a column, turns it round, then takes it out", () => {
		const added = nextSorts(one, "b", true);
		expect(added).toEqual([
			{ key: "a", dir: "desc" },
			{ key: "b", dir: "desc" },
		]);
		const turned = nextSorts(added, "b", true);
		expect(turned).toEqual([
			{ key: "a", dir: "desc" },
			{ key: "b", dir: "asc" },
		]);
		expect(nextSorts(turned, "b", true)).toEqual([{ key: "a", dir: "desc" }]);
		// The last column left is only turned round, never taken out.
		expect(nextSorts([{ key: "a", dir: "asc" }], "a", true)).toEqual([{ key: "a", dir: "desc" }]);
	});
});
