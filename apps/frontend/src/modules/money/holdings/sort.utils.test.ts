import { describe, expect, it } from "vitest";
import { nextSort, sortBy } from "./sort.utils";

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
});
