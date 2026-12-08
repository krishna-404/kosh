/** Which column a table is sorted by, and which way it runs. */
export interface ColumnSort<K extends string> {
	key: K;
	dir: "desc" | "asc";
}

/** Choosing a column sorts it largest first; choosing it again turns it round. */
export const nextSort = <K extends string>(current: ColumnSort<K>, key: K): ColumnSort<K> =>
	current.key === key ? { key, dir: current.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" };

/**
 * Rows in a column's order. A row with no figure goes last whichever way the
 * order runs; ties fall back to `tie`.
 */
export const sortBy = <R>(
	rows: readonly R[],
	dir: "desc" | "asc",
	figure: (row: R) => number | null,
	tie: (a: R, b: R) => number,
): R[] =>
	[...rows].sort((a, b) => {
		const x = figure(a);
		const y = figure(b);
		if (x === null || y === null) return x === y ? tie(a, b) : x === null ? 1 : -1;
		return (dir === "desc" ? y - x : x - y) || tie(a, b);
	});
