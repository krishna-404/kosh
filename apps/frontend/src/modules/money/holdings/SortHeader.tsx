import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { HOLDINGS } from "@frontend/copy/holdings.copy";
import type { ReactNode } from "react";
import type { Sorts } from "./sort.utils";

interface SortHeaderProps<K extends string> {
	column: K;
	label: string;
	/** The columns the table is sorted by, first the one that decides. */
	sorts: Sorts<K>;
	/** `add`: shift was held, to sort by this column as well as those chosen. */
	onSort: (key: K, add: boolean) => void;
	/** The table can be sorted by more than one column: the hint says how. */
	multi?: boolean;
	/** An ⓘ after the name, outside the sort button. */
	info?: ReactNode;
	/** Where the name sits: over figures, at the end (the default); over names, at the start. */
	align?: "start" | "end";
}

/**
 * A column that can be sorted: its name is the button, the arrow says which
 * way it runs and, when the table is sorted by more than one column, a small
 * number says where this one comes.
 */
export const SortHeader = <K extends string>({
	column,
	label,
	sorts,
	onSort,
	multi = false,
	info,
	align = "end",
}: SortHeaderProps<K>) => {
	const at = sorts.findIndex((sort) => sort.key === column);
	const sort = sorts[at];
	return (
		<Box
			role="columnheader"
			// Only the column that decides carries the order for a screen reader; the list's footer says the rest.
			aria-sort={at === 0 && sort ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
			// Over figures the name ends where they end, the arrow before it in the gap.
			sx={{ display: "flex", justifyContent: align === "end" ? "flex-end" : "flex-start", alignItems: "center" }}
		>
			<ButtonBase
				onClick={(event) => onSort(column, event.shiftKey)}
				title={multi ? HOLDINGS.sortByMore(label) : HOLDINGS.sortBy(label)}
				sx={(theme) => ({
					font: "inherit",
					letterSpacing: "inherit",
					textTransform: "inherit",
					textAlign: "inherit",
					color: sort ? theme.vars.palette.kosh.ink : "inherit",
					minHeight: 44,
					flex: "none",
					borderRadius: 1,
					flexDirection: align === "end" ? "row" : "row-reverse",
					"&:hover": { color: theme.vars.palette.kosh.ink },
					"&:focus-visible": { outline: `2px solid ${theme.vars.palette.kosh.accent}`, outlineOffset: 2 },
				})}
			>
				<Box component="span" aria-hidden sx={{ display: "inline-flex", alignItems: "center" }}>
					<IconChevronDown
						sx={{
							fontSize: 18,
							visibility: sort ? "visible" : "hidden",
							transform: sort?.dir === "asc" ? "rotate(180deg)" : "none",
						}}
					/>
					{sort && sorts.length > 1 && (
						<Box component="span" sx={{ fontSize: "0.6875rem", fontVariantNumeric: "tabular-nums", mr: 0.5 }}>
							{at + 1}
						</Box>
					)}
				</Box>
				{label}
			</ButtonBase>
			{info}
		</Box>
	);
};
