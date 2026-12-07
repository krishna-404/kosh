import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import type { ChartPin } from "./LineChartPins";

interface TableSeries {
	key: string;
	name: string;
	values: readonly (number | null)[];
}

interface LineChartTableProps {
	id: string;
	hidden: boolean;
	dates: readonly string[];
	/** Which of `dates` get a row: a long history is thinned. */
	rows: readonly number[];
	series: readonly TableSeries[];
	dateHeading: string;
	formatValue: (value: number) => string;
	formatDate: (isoDate: string) => string;
	/** Every day money went in or out, in a table of its own. */
	pins?: { items: readonly ChartPin[]; heading: string; describe: (pin: ChartPin) => string };
}

/** One table, in the chart's caption type; numbers line up on the right. */
const Table = ({ children, spaced = false }: { children: ReactNode; spaced?: boolean }) => (
	<Box
		component="table"
		sx={(theme) => ({
			width: "100%",
			mt: spaced ? 1.5 : 0,
			borderCollapse: "collapse",
			"& th, & td": {
				...theme.typography.caption,
				textAlign: "right",
				padding: theme.spacing(0.75, 1),
				borderBottom: `1px solid ${theme.vars.palette.kosh.line}`,
				fontVariantNumeric: "tabular-nums",
				whiteSpace: "nowrap",
			},
			// The date column only: its heading and each row's own heading cell.
			"& thead th:first-of-type, & tbody th": { textAlign: "left" },
			"& thead th": {
				color: theme.vars.palette.text.secondary,
				fontWeight: 600,
				position: "sticky",
				top: 0,
				bgcolor: theme.vars.palette.kosh.surface,
			},
		})}
	>
		{children}
	</Box>
);

const cell = (value: number | null | undefined, formatValue: (value: number) => string) =>
	value === null || value === undefined ? "—" : formatValue(value);

/** Every number the chart draws, for anyone who cannot or would rather not read it off the lines. */
export const LineChartTable = ({
	id,
	hidden,
	dates,
	rows,
	series,
	dateHeading,
	formatValue,
	formatDate,
	pins,
}: LineChartTableProps) => (
	<Box id={id} hidden={hidden} sx={{ maxHeight: 280, overflow: "auto", mt: 0.5 }}>
		<Table>
			<thead>
				<tr>
					<th scope="col">{dateHeading}</th>
					{series.map((s) => (
						<th scope="col" key={s.key}>
							{s.name}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{rows.map((i) => (
					<tr key={dates[i]}>
						<th scope="row">{formatDate(dates[i] as string)}</th>
						{series.map((s) => (
							<td key={s.key}>{cell(s.values[i], formatValue)}</td>
						))}
					</tr>
				))}
			</tbody>
		</Table>
		{pins && pins.items.length > 0 && (
			<Table spaced>
				<thead>
					<tr>
						<th scope="col">{dateHeading}</th>
						<th scope="col">{pins.heading}</th>
					</tr>
				</thead>
				<tbody>
					{pins.items.map((pin) => (
						<tr key={pin.date}>
							<th scope="row">{formatDate(pin.date)}</th>
							<td>{pins.describe(pin)}</td>
						</tr>
					))}
				</tbody>
			</Table>
		)}
	</Box>
);
