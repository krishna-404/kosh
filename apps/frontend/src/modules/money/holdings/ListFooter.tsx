import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { HOLDINGS } from "@frontend/copy/holdings.copy";

interface ListFooterProps {
	shown: number;
	total: number;
	/** The order the rows come in, mid-sentence: "sorted by value". */
	order: string;
	onShowAll: () => void;
}

/** Under the rows: how many are showing and in what order, and "Show all" while some are held back. */
export const ListFooter = ({ shown, total, order, onShowAll }: ListFooterProps) => (
	<Box
		sx={(theme) => ({
			display: "flex",
			flexWrap: "wrap",
			alignItems: "center",
			columnGap: 1.5,
			rowGap: 0.25,
			px: { xs: 2, md: 2.5 },
			py: 1,
			borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
		})}
	>
		<Typography variant="body2" aria-live="polite" sx={{ flex: "1 1 220px", color: "text.secondary", py: 0.75 }}>
			{`${HOLDINGS.showing(shown, total)} · ${order}`}
		</Typography>
		{shown < total && (
			<Button variant="text" onClick={onShowAll}>
				{HOLDINGS.showAll(total)}
			</Button>
		)}
	</Box>
);
