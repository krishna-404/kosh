import { TableBody, TableCell, TableHead, TableRow } from "@connected-repo/ui-mui/data-display/Table";
import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { IconAlert, IconCheck, IconHelp } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Plan } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { HISTORY } from "@frontend/copy/history.copy";
import { DataTable } from "@frontend/modules/account/components/DataTable";
import type { ReactNode } from "react";
import { type GridCell, ledgerCell, showsTaxPnl, taxPnlCell, tradebookCell, yearLabel } from "../plan.utils";

const ICON: Record<GridCell["tone"], ReactNode> = {
	in: <IconCheck />,
	missing: <IconAlert />,
	quiet: <IconHelp />,
};

/** One cell: an icon and a word, never colour alone; a note under it when it helps. */
const Cell = ({ cell }: { cell: GridCell }) => (
	<TableCell>
		<Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
			<Box
				aria-hidden
				sx={(theme) => {
					const k = theme.vars.palette.kosh;
					return {
						display: "grid",
						color: cell.tone === "in" ? k.accentText : cell.tone === "missing" ? k.sunText : k.ink3,
						"& svg": { fontSize: 17 },
					};
				}}
			>
				{ICON[cell.tone]}
			</Box>
			<Typography component="span" variant="body2" sx={{ fontWeight: cell.tone === "missing" ? 700 : 500, color: "text.primary" }}>
				{cell.label}
			</Typography>
		</Box>
		{cell.note && (
			<Typography variant="caption" component="div" sx={{ mt: 0.25 }}>
				{cell.note}
			</Typography>
		)}
	</TableCell>
);

/**
 * What is in, year by year: a row per financial year from the account's
 * first, a column per file. The Tax P&L's column only where some year has
 * F&O, or one is in.
 */
export const YearGrid = ({ plan }: { plan: Plan }) => {
	const withTaxPnl = showsTaxPnl(plan);
	return (
		<Box sx={{ mx: -2.5 }}>
			<DataTable caption={HISTORY.gridCaption} minWidth={withTaxPnl ? 420 : 320}>
				<TableHead>
					<TableRow>
						<TableCell component="th" scope="col">
							{HISTORY.year}
						</TableCell>
						<TableCell component="th" scope="col">
							{HISTORY.ledger}
						</TableCell>
						<TableCell component="th" scope="col">
							{HISTORY.tradebook}
						</TableCell>
						{withTaxPnl && (
							<TableCell component="th" scope="col">
								{HISTORY.taxPnl}
							</TableCell>
						)}
					</TableRow>
				</TableHead>
				<TableBody>
					{[...plan.years].reverse().map((year) => (
						<TableRow key={year.year}>
							<TableCell component="th" scope="row" sx={{ whiteSpace: "nowrap", fontWeight: 600 }}>
								{yearLabel(year)}
							</TableCell>
							<Cell cell={ledgerCell(year)} />
							<Cell cell={tradebookCell(year)} />
							{withTaxPnl && <Cell cell={taxPnlCell(year)} />}
						</TableRow>
					))}
				</TableBody>
			</DataTable>
		</Box>
	);
};
