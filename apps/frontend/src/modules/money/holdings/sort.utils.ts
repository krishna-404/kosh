/** Which column a table is sorted by, and which way it runs. */
export interface ColumnSort<K extends string> {
	key: K;
	dir: "desc" | "asc";
}

/** Columns in the order they count: the first decides, the next breaks its ties, and so on. */
export type Sorts<K extends string> = readonly ColumnSort<K>[];

const turned = <K extends string>(sort: ColumnSort<K>): ColumnSort<K> => ({
	key: sort.key,
	dir: sort.dir === "desc" ? "asc" : "desc",
});

/** Choosing a column sorts it largest first; choosing it again turns it round. */
export const nextSort = <K extends string>(current: ColumnSort<K>, key: K): ColumnSort<K> =>
	current.key === key ? turned(current) : { key, dir: "desc" };

/**
 * A click on a column header. Alone, it sorts by that column only: largest
 * first, turned round when it was already the only one. With shift held
 * (`add`), it adds the column after those chosen, largest first; on one
 * already chosen it turns it round, and a third time takes it out again
 * (never the last one left).
 */
export const nextSorts = <K extends string>(current: Sorts<K>, key: K, add: boolean): Sorts<K> => {
	const at = current.findIndex((sort) => sort.key === key);
	const sort = current[at];
	if (!add || !sort) {
		if (!add && current.length === 1 && sort) return [turned(sort)];
		return add ? [...current, { key, dir: "desc" }] : [{ key, dir: "desc" }];
	}
	if (sort.dir === "asc" && current.length > 1) return current.filter((_, i) => i !== at);
	return current.map((s, i) => (i === at ? turned(s) : s));
};

/** Two figures in a column's order; no figure goes last whichever way it runs. */
const compare = (x: number | null, y: number | null, dir: "desc" | "asc"): number => {
	if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
	return dir === "desc" ? y - x : x - y;
};

/** Rows in the order of the columns chosen, each breaking the last one's ties; then `tie`. */
export const sortByMany = <R, K extends string>(
	rows: readonly R[],
	sorts: Sorts<K>,
	figure: (row: R, key: K) => number | null,
	tie: (a: R, b: R) => number,
): R[] =>
	[...rows].sort((a, b) => {
		for (const sort of sorts) {
			const order = compare(figure(a, sort.key), figure(b, sort.key), sort.dir);
			if (order !== 0) return order;
		}
		return tie(a, b);
	});

/** Rows in one column's order; ties fall back to `tie`. */
export const sortBy = <R>(
	rows: readonly R[],
	dir: "desc" | "asc",
	figure: (row: R) => number | null,
	tie: (a: R, b: R) => number,
): R[] => sortByMany(rows, [{ key: "one", dir }], figure, tie);
