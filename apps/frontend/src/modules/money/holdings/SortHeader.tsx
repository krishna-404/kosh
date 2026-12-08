import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { HOLDINGS } from "@frontend/copy/holdings.copy";
import type { ReactNode } from "react";
import type { ColumnSort } from "./sort.utils";

interface SortHeaderProps<K extends string> {
	column: K;
	label: string;
	sort: ColumnSort<K>;
	onSort: (key: K) => void;
	/** An ⓘ after the name, outside the sort button. */
	info?: ReactNode;
	/** Where the name sits: over figures, at the end (the default); over names, at the start. */
	align?: "start" | "end";
}

/** A column that can be sorted: its name is the button, the arrow says which way it runs. */
export const SortHeader = <K extends string>({
	column,
	label,
	sort,
	onSort,
	info,
	align = "end",
}: SortHeaderProps<K>) => {
	const active = sort.key === column;
	return (
		<Box
			role="columnheader"
			aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
			// Over figures the name ends where they end, the arrow before it in the gap.
			sx={{ display: "flex", justifyContent: align === "end" ? "flex-end" : "flex-start", alignItems: "center" }}
		>
			<ButtonBase
				onClick={() => onSort(column)}
				title={HOLDINGS.sortBy(label)}
				sx={(theme) => ({
					font: "inherit",
					letterSpacing: "inherit",
					textTransform: "inherit",
					textAlign: "inherit",
					color: active ? theme.vars.palette.kosh.ink : "inherit",
					minHeight: 44,
					flex: "none",
					borderRadius: 1,
					flexDirection: align === "end" ? "row" : "row-reverse",
					"&:hover": { color: theme.vars.palette.kosh.ink },
					"&:focus-visible": { outline: `2px solid ${theme.vars.palette.kosh.accent}`, outlineOffset: 2 },
				})}
			>
				<IconChevronDown
					aria-hidden
					sx={{
						fontSize: 18,
						visibility: active ? "visible" : "hidden",
						transform: active && sort.dir === "asc" ? "rotate(180deg)" : "none",
					}}
				/>
				{label}
			</ButtonBase>
			{info}
		</Box>
	);
};
