import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { radii } from "../theme/tokens";
import { type BarColor, barColor } from "./Bars";

/**
 * One whole cut into a few parts, side by side on one bar:
 *
 *   ████████████████████████████|██████
 *   ■ Set by law  ₹5,881         ■ Yours to cut  ₹917
 *
 * The rules it keeps: a 2px surface gap between parts; parts never carry
 * text (the legend under the bar names each, with its figure, so a sliver is
 * never the only place a number lives); a part with nothing is left out of
 * the bar but stays in the legend. The bar itself is decorative: the legend
 * is what a screen reader reads.
 *
 * Presentational: words and figures arrive ready to show.
 */

interface SplitPart {
	key: string;
	/** Its name in the legend ("Yours to cut"). */
	label: ReactNode;
	/** Its size, in any unit the parts share. Negative counts as nothing. */
	value: number;
	/** Its figure in the legend ("₹917"). */
	figure: ReactNode;
	color: BarColor;
	/** A line under its legend entry: what is in it. */
	note?: ReactNode;
}

interface SplitBarProps {
	parts: readonly SplitPart[];
	sx?: SxProps<Theme>;
}

const BAR = 14;
const GAP = 2;

export const SplitBar = ({ parts, sx }: SplitBarProps) => {
	const shown = parts.filter((p) => Number.isFinite(p.value) && p.value > 0);
	return (
		<Box sx={[{ display: "flex", flexDirection: "column", gap: 1.5 }, ...(Array.isArray(sx) ? sx : [sx])]}>
			<Box
				aria-hidden
				sx={{ display: "flex", gap: `${GAP}px`, height: BAR, borderRadius: `${radii.pill}px`, overflow: "hidden" }}
			>
				{shown.map((p) => (
					<Box
						key={p.key}
						sx={(theme) => ({
							flexGrow: p.value,
							flexBasis: 0,
							// A sliver stays visible.
							minWidth: 4,
							bgcolor: barColor(theme, p.color),
						})}
					/>
				))}
			</Box>
			<Box
				component="ul"
				sx={{
					listStyle: "none",
					m: 0,
					p: 0,
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
					gap: 1.5,
				}}
			>
				{parts.map((p) => (
					<Box component="li" key={p.key} sx={{ display: "flex", gap: 1, minWidth: 0 }}>
						<Box
							aria-hidden
							sx={(theme) => ({
								width: 10,
								height: 10,
								borderRadius: "3px",
								flex: "none",
								mt: "5px",
								bgcolor: barColor(theme, p.color),
							})}
						/>
						<Box sx={{ minWidth: 0 }}>
							<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1 }}>
								<Typography variant="body2" component="span" sx={{ color: "text.primary" }}>
									{p.label}
								</Typography>
								<Typography variant="body2" component="span" sx={{ color: "text.primary", fontWeight: 700 }}>
									{p.figure}
								</Typography>
							</Box>
							{p.note && (
								<Typography variant="caption" component="p" sx={{ m: 0 }}>
									{p.note}
								</Typography>
							)}
						</Box>
					</Box>
				))}
			</Box>
		</Box>
	);
};
