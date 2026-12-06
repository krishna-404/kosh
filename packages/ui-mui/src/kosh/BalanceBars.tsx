import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";

/**
 * What went in against what came of it — bars on ONE scale, so the gain
 * (or the loss) is simply how much longer (or shorter) the second bar is.
 * A third bar can set the second against the same money elsewhere (the
 * same withdrawals, plus what NIFTY would be worth today): the lead is how
 * much longer the second bar is than the third.
 *
 *   You put in            ████████████████
 *   Back, and worth today ▒▒▒▒▒▒████████|██████████
 *                                       └─ +₹7.02 L ┘
 *   Same money in NIFTY   ▒▒▒▒▒▒████████████   ┆
 *                                          └ +₹4.6 L ┘
 *
 * The rules it keeps: one scale for both bars; a 2px surface gap between
 * parts; parts never carry text (a legend under the bar names each, with
 * its figure, so a sliver is never the only place a number lives); the
 * difference is marked by a bracket, never by hatching or a floating block.
 *
 * Presentational: words and figures arrive ready to show.
 */

/**
 * Which token colours a part. Fixed per meaning, never by position: each
 * is its own hue, so "taken out" never reads as part of "worth today", and
 * the same money in a benchmark wears that benchmark's chart colour.
 */
export type BalanceTone = "start" | "in" | "back" | "today" | "nifty" | "gold";

export interface BalancePart {
	key: string;
	/** Its name in the legend ("Taken out"). */
	label: ReactNode;
	/** Its size, in any unit both rows share. Negative counts as nothing. */
	value: number;
	/** Its figure in the legend ("₹10.36 L"). */
	figure: ReactNode;
	tone: BalanceTone;
	/** An ⓘ or similar after its legend entry. */
	info?: ReactNode;
	/** Left out of the legend when a bar above already names it (the same withdrawals). */
	inLegend?: boolean;
}

export interface BalanceRow {
	label: ReactNode;
	/** The row's total, shown at its right. */
	total: ReactNode;
	parts: readonly BalancePart[];
}

/** One bar's lead over another, said ("+₹7.02 L"), in the colour of good or bad news. */
export interface BalanceDifference {
	label: ReactNode;
	tone: "pos" | "neg";
}

interface BalanceBarsProps {
	/** What went in, then what came of it. */
	rows: readonly [BalanceRow, BalanceRow];
	/** The second row's lead over the first; null when level. */
	difference: BalanceDifference | null;
	/** The same money elsewhere, set against the second row; its difference is the second row's lead over it. */
	versus?: { row: BalanceRow; difference: BalanceDifference | null };
	sx?: SxProps<Theme>;
}

const BAR = 22;
const GAP = 2;

const toneColor = (theme: Theme, tone: BalanceTone): string => {
	const k = theme.vars.palette.kosh;
	return {
		start: k.line2,
		in: k.ink3,
		back: k.seriesAlt,
		today: k.accent,
		nifty: k.seriesNifty,
		gold: k.seriesGold,
	}[tone];
};

const sizeOf = (row: BalanceRow) => row.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);

const Swatch = ({ tone }: { tone: BalanceTone }) => (
	<Box
		aria-hidden
		sx={(theme) => ({
			width: 10,
			height: 10,
			flex: "none",
			borderRadius: "3px",
			bgcolor: toneColor(theme, tone),
		})}
	/>
);

/** One bar: its parts laid end to end from the left, to scale. */
const Bar = ({ row, scale, children }: { row: BalanceRow; scale: number; children?: ReactNode }) => {
	let left = 0;
	const parts = row.parts.filter((p) => p.value > 0);
	return (
		<Box
			aria-hidden
			sx={(theme) => ({
				position: "relative",
				height: BAR,
				borderRadius: "6px",
				bgcolor: theme.vars.palette.kosh.surface2,
			})}
		>
			{parts.map((part, index) => {
				const width = (part.value / scale) * 100;
				const from = left;
				left += width;
				const last = index === parts.length - 1;
				return (
					<Box
						key={part.key}
						sx={(theme) => ({
							position: "absolute",
							top: 0,
							bottom: 0,
							left: `${from}%`,
							// The gap is taken from the part's own end, so every bar ends exactly where its total does.
							width: last ? `${width}%` : `max(0px, calc(${width}% - ${GAP}px))`,
							bgcolor: toneColor(theme, part.tone),
							borderRadius: `${index === 0 ? 6 : 2}px ${last ? 6 : 2}px ${last ? 6 : 2}px ${index === 0 ? 6 : 2}px`,
							transition: theme.transitions.create(["width", "left"], { duration: 300 }),
						})}
					/>
				);
			})}
			{children}
		</Box>
	);
};

const Legend = ({ row }: { row: BalanceRow }) => (
	<Box
		component="ul"
		sx={{ listStyle: "none", m: 0, p: 0, mt: 0.75, display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.5 }}
	>
		{row.parts
			.filter((part) => part.inLegend !== false)
			.map((part) => (
			<Box component="li" key={part.key} sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
				<Swatch tone={part.tone} />
				<Typography variant="body2" component="span">
					{part.label}
				</Typography>
				<Typography variant="body2" component="span" sx={{ color: "text.primary", fontWeight: 700 }}>
					{part.figure}
				</Typography>
				{part.info}
			</Box>
			))}
	</Box>
);

const Heading = ({ row }: { row: BalanceRow }) => (
	<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 1.5, mb: 0.75 }}>
		<Typography variant="body2" component="span" sx={{ fontWeight: 600, color: "text.primary", minWidth: 0 }}>
			{row.label}
		</Typography>
		<Typography variant="subtitle1" component="span" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
			{row.total}
		</Typography>
	</Box>
);

const tint = (theme: Theme, tone: BalanceDifference["tone"]) =>
	tone === "pos" ? theme.vars.palette.kosh.pos : theme.vars.palette.kosh.neg;

/**
 * On a bar of length `to`, where the bar above it ended (`from`), marked:
 * a dashed line where this bar runs past it, or a dashed outline of the
 * stretch this bar falls short by. Both in percent of the scale.
 */
const Carried = ({ from, to, tone }: { from: number; to: number; tone: BalanceDifference["tone"] }) =>
	from < to ? (
		<Box
			sx={(theme) => ({
				position: "absolute",
				top: -5,
				bottom: -5,
				left: `calc(${from}% - 1px)`,
				width: 0,
				borderLeft: `2px dashed ${theme.vars.palette.kosh.ink}`,
			})}
		/>
	) : (
		<Box
			sx={(theme) => ({
				position: "absolute",
				top: 0,
				bottom: 0,
				left: `${to}%`,
				width: `${from - to}%`,
				borderRadius: "0 6px 6px 0",
				border: `2px dashed ${tint(theme, tone)}`,
			})}
		/>
	);

/** Under a bar: a bracket across the gap between two lengths, and what it comes to. */
const Bracket = ({ lo, hi, difference }: { lo: number; hi: number; difference: BalanceDifference }) => (
	<>
		<Box sx={{ position: "relative", height: 10, mt: 0.5 }} aria-hidden>
			<Box
				sx={(theme) => ({
					position: "absolute",
					left: `${lo}%`,
					width: `${hi - lo}%`,
					top: 0,
					height: 8,
					minWidth: 6,
					border: `2px solid ${tint(theme, difference.tone)}`,
					borderTop: "none",
					borderRadius: "0 0 4px 4px",
				})}
			/>
		</Box>
		<Typography
			variant="subtitle2"
			component="p"
			sx={(theme) => ({ m: 0, mt: 0.25, textAlign: "right", color: tint(theme, difference.tone) })}
		>
			{difference.label}
		</Typography>
	</>
);

/** A bar under the one before it: heading, bar, where the one before ended, and the gap between them. */
const Compared = ({
	row,
	from,
	scale,
	difference,
}: {
	row: BalanceRow;
	/** The bar above's length, in the same units. */
	from: number;
	scale: number;
	difference: BalanceDifference | null;
}) => {
	const at = (sizeOf(row) / scale) * 100;
	const before = (from / scale) * 100;
	const shown = difference !== null && Math.abs(at - before) > 0;
	return (
		<Box>
			<Heading row={row} />
			<Bar row={row} scale={scale}>
				{shown && <Carried from={before} to={at} tone={difference.tone} />}
			</Bar>
			{shown && <Bracket lo={Math.min(at, before)} hi={Math.max(at, before)} difference={difference} />}
			{row.parts.length > 1 && <Legend row={row} />}
		</Box>
	);
};

export const BalanceBars = ({ rows, difference, versus, sx }: BalanceBarsProps) => {
	const [first, second] = rows;
	const scale = Math.max(sizeOf(first), sizeOf(second), versus ? sizeOf(versus.row) : 0) || 1;
	return (
		<Box sx={[{ display: "flex", flexDirection: "column", gap: 2 }, ...(Array.isArray(sx) ? sx : [sx])]}>
			<Box>
				<Heading row={first} />
				<Bar row={first} scale={scale} />
				{first.parts.length > 1 && <Legend row={first} />}
			</Box>
			<Compared row={second} from={sizeOf(first)} scale={scale} difference={difference} />
			{versus && (
				<Compared row={versus.row} from={sizeOf(second)} scale={scale} difference={versus.difference} />
			)}
		</Box>
	);
};
