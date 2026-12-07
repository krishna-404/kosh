import Box from "@mui/material/Box";
import { radii } from "../theme/tokens";

interface Span {
	/** x of the first and last day picked. */
	left: number;
	right: number;
}

/** The days being picked, shaded behind the lines (drawn inside the chart's svg). */
export const RangeShade = ({ left, right, top, height }: Span & { top: number; height: number }) => (
	<g>
		<Box
			component="rect"
			x={left}
			y={top}
			width={Math.max(1, right - left)}
			height={height}
			sx={(theme) => ({ fill: theme.vars.palette.kosh.accentSoft })}
		/>
		{(
			[
				["from", left],
				["to", right],
			] as const
		).map(([key, edge]) => (
			<Box
				component="line"
				key={key}
				x1={edge}
				x2={edge}
				y1={top}
				y2={top + height}
				sx={(theme) => ({ stroke: theme.vars.palette.kosh.accent, strokeWidth: 1 })}
			/>
		))}
	</g>
);

/** The dates being picked, in a chip over the middle of the shade; kept inside the chart. */
export const RangeChip = ({ left, right, top, width, text }: Span & { top: number; width: number; text: string }) => (
	<Box
		aria-hidden
		sx={(theme) => ({
			...theme.typography.caption,
			position: "absolute",
			top,
			left: Math.min(width - 100, Math.max(100, (left + right) / 2)),
			transform: "translateX(-50%)",
			px: 1,
			py: 0.25,
			borderRadius: `${radii.pill}px`,
			bgcolor: theme.vars.palette.kosh.surface,
			border: `1px solid ${theme.vars.palette.kosh.accent}`,
			color: theme.vars.palette.kosh.ink,
			fontWeight: 600,
			whiteSpace: "nowrap",
			pointerEvents: "none",
			zIndex: 1,
		})}
	>
		{text}
	</Box>
);
