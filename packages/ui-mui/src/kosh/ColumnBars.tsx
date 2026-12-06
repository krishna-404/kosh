import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";

/**
 * Results in a row of thin columns from a zero line: up in the gain colour,
 * down in the loss colour — each month of a return, say. With
 * `emphasis="down"` the ups are muted, for a note about the falls alone.
 *
 * A picture of a spread, not a place to read numbers: the sentence in
 * `summary` (what a screen reader hears) and the text beside it carry them.
 * The axis shows the biggest up and down; the first and last label sit under it.
 *
 * Presentational: words and formatted figures arrive ready to show.
 */
export interface Column {
	key: string;
	value: number;
}

interface ColumnBarsProps {
	columns: readonly Column[];
	/** What the chart shows, in a sentence, for screen readers. */
	summary: string;
	/** A value on the axis ("+12%"). */
	formatTick: (value: number) => string;
	/** Under the first and the last column ("Jan 2021", "Nov 2026"). */
	from: string;
	to: string;
	emphasis?: "both" | "down";
	/** Plot height in px. */
	height?: number;
	sx?: SxProps<Theme>;
}

export const ColumnBars = ({
	columns,
	summary,
	formatTick,
	from,
	to,
	emphasis = "both",
	height = 120,
	sx,
}: ColumnBarsProps) => {
	const up = Math.max(0, ...columns.map((c) => c.value));
	const down = Math.max(0, ...columns.map((c) => -c.value));
	const span = up + down || 1;
	// Where the zero line sits, from the top.
	const zero = (up / span) * 100;
	return (
		<Box sx={[{ display: "flex", flexDirection: "column", gap: 0.5 }, ...(Array.isArray(sx) ? sx : [sx])]}>
			<Box sx={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: 1 }}>
				<Box
					aria-hidden
					sx={{ position: "relative", height, minWidth: 36, textAlign: "right", fontSize: "0.6875rem" }}
				>
					{up > 0 && (
						<Typography variant="caption" sx={{ position: "absolute", top: -6, right: 0, fontSize: "inherit" }}>
							{formatTick(up)}
						</Typography>
					)}
					<Typography
						variant="caption"
						sx={{ position: "absolute", top: `calc(${zero}% - 8px)`, right: 0, fontSize: "inherit" }}
					>
						{formatTick(0)}
					</Typography>
					{down > 0 && (
						<Typography variant="caption" sx={{ position: "absolute", bottom: -6, right: 0, fontSize: "inherit" }}>
							{formatTick(-down)}
						</Typography>
					)}
				</Box>
				<Box
					role="img"
					aria-label={summary}
					sx={(theme) => ({
						position: "relative",
						height,
						display: "flex",
						gap: columns.length > 60 ? "1px" : "2px",
						"&::after": {
							content: '""',
							position: "absolute",
							left: 0,
							right: 0,
							top: `${zero}%`,
							height: "1px",
							bgcolor: theme.vars.palette.kosh.line2,
						},
					})}
				>
					{columns.map((c) => {
						const size = (Math.abs(c.value) / span) * 100;
						const isUp = c.value >= 0;
						return (
							<Box key={c.key} sx={{ position: "relative", flex: "1 1 0", minWidth: 0 }}>
								<Box
									sx={(theme) => ({
										position: "absolute",
										left: 0,
										right: 0,
										...(isUp ? { bottom: `${100 - zero}%` } : { top: `${zero}%` }),
										height: `${size}%`,
										// A string: MUI reads a bare 1 as 100%.
										minHeight: c.value === 0 ? 0 : "1px",
										borderRadius: isUp ? "2px 2px 0 0" : "0 0 2px 2px",
										bgcolor: isUp ? theme.vars.palette.kosh.pos : theme.vars.palette.kosh.neg,
										opacity: emphasis === "down" && isUp ? 0.25 : 1,
									})}
								/>
							</Box>
						);
					})}
				</Box>
			</Box>
			<Box aria-hidden sx={{ display: "flex", justifyContent: "space-between", pl: "44px" }}>
				<Typography variant="caption">{from}</Typography>
				<Typography variant="caption">{to}</Typography>
			</Box>
		</Box>
	);
};
