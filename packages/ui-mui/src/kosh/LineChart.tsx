import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import type { SxProps, Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { radii } from "../theme/tokens";
import { type ChartPins, PIN_GAP, PIN_STRIP, PinStrip, type PlacedPin } from "./LineChartPins";
import { RangeChip, RangeShade } from "./LineChartRange";
import { LineChartReadout, type SeriesTone, toneColor } from "./LineChartReadout";
import { LineChartTable } from "./LineChartTable";
import { dateIndex, groupPins, niceTicks, pointOf, yearMarks } from "./line-chart-geometry";
import { useChartRange } from "./use-chart-range";

export type { ChartPin, ChartPins } from "./LineChartPins";
export type { SeriesTone } from "./LineChartReadout";

/**
 * Value over time for a few series on ONE axis — "this account" against the
 * same money in NIFTY and in gold.
 *
 * The rules it keeps (they are why it looks the way it does):
 *  - one y-axis, always; clean tick values; hairline solid gridlines
 *  - 2px lines; identity is never colour alone — a legend names every series
 *    and each line ends in a dot the tooltip and legend key repeat
 *  - text is ink, never the series colour
 *  - pointer, touch and keyboard all reach the same readout: a crosshair that
 *    snaps to the nearest day and lists every series there
 *  - every number is also in a table (`labels.showTable`)
 *  - pins under the plot mark the days money went in (pointing up) or out
 *    (pointing down); pins too close to tell apart become one that lists
 *    them. Hover, focus or tap reads one; the crosshair's readout names the
 *    pins on its day too; the table lists them all.
 *  - with `onSelectRange`, a period is picked on the chart itself: drag with
 *    a mouse or pen; on touch press and hold, then drag (a plain drag still
 *    reads values); from the keyboard Enter at the first day and at the last.
 *    The days are shaded and named while picking; Escape lets go; a drag
 *    under a few px is a click.
 *
 * Presentational: it formats nothing itself and holds no words of its own.
 */

export interface LineSeries {
	key: string;
	name: string;
	tone: SeriesTone;
	/** One per date; null where the series has no value yet. */
	values: readonly (number | null)[];
	/** The series the chart is about is drawn last, on top. */
	emphasis?: boolean;
}

export interface LineChartLabels {
	/** What the chart shows, in a sentence, for screen readers. */
	summary: string;
	showTable: string;
	hideTable: string;
	/** Heading of the table's date column. */
	date: string;
	/** How to pick a period on the chart, for screen readers. Used with `onSelectRange`. */
	selectHint?: string;
	/** The days being picked, both already formatted: "3 Nov 2026 to 10 Dec 2026". */
	range?: (from: string, to: string) => string;
}

export interface LineChartProps {
	/** ISO dates (YYYY-MM-DD), oldest first. */
	dates: readonly string[];
	series: readonly LineSeries[];
	labels: LineChartLabels;
	/** A value in full, for the tooltip and the table ("₹84,20,000"). */
	formatValue: (value: number) => string;
	/** A value on the axis, short ("₹80 L"). */
	formatTick: (value: number) => string;
	/** A date in the tooltip and the table ("3 Nov 2026"). */
	formatDate: (isoDate: string) => string;
	/** Plot height in px. */
	height?: number;
	/** Leave the legend out when rows right beside the chart already name every series. */
	hideLegend?: boolean;
	/** The days money went in or out, drawn as pins under the plot. */
	pins?: ChartPins;
	/** Lets a period be picked on the chart: called with its first and last ISO date. */
	onSelectRange?: (from: string, to: string) => void;
	sx?: SxProps<Theme>;
}

const PAD = { top: 12, right: 14, bottom: 26, left: 56 } as const;

export const LineChart = ({
	dates,
	series,
	labels,
	formatValue,
	formatTick,
	formatDate,
	height = 230,
	hideLegend = false,
	pins,
	onSelectRange,
	sx,
}: LineChartProps) => {
	const frame = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(620);
	const [at, setAt] = useState<number | null>(null);
	const [tableOpen, setTableOpen] = useState(false);
	const tableId = useId();
	const hintId = useId();

	useEffect(() => {
		const element = frame.current;
		if (!element) return;
		const measure = () => setWidth(Math.max(240, Math.round(element.clientWidth)));
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	const withPins = (pins?.items.length ?? 0) > 0;
	const padBottom = PAD.bottom + (withPins ? PIN_STRIP : 0);
	const plotWidth = width - PAD.left - PAD.right;
	const plotHeight = height - PAD.top - padBottom;
	const last = dates.length - 1;

	const { ticks, y } = useMemo(() => {
		const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
		const low = all.length > 0 ? Math.min(...all) : 0;
		const high = all.length > 0 ? Math.max(...all) : 1;
		// Money grows from nothing: start at zero unless the series never come near it.
		const from = low > high * 0.5 ? low : Math.min(0, low);
		const steps = niceTicks(from, high);
		const bottom = steps[0] ?? 0;
		const top = steps[steps.length - 1] ?? 1;
		const span = top - bottom || 1;
		return {
			ticks: steps,
			y: (value: number) => PAD.top + plotHeight - ((value - bottom) / span) * plotHeight,
		};
	}, [series, plotHeight]);

	const x = (index: number) => PAD.left + (last > 0 ? (index / last) * plotWidth : plotWidth / 2);
	const years = useMemo(() => yearMarks(dates, plotWidth), [dates, plotWidth]);

	// Each pin where its day falls, then those too close to tell apart as one.
	const placed = useMemo(
		() =>
			(pins?.items ?? []).flatMap((pin): PlacedPin[] => {
				const index = dateIndex(pin.date, dates);
				if (index === null) return [];
				const left = PAD.left + (last > 0 ? (index / last) * plotWidth : plotWidth / 2);
				return [{ ...pin, x: left, point: pointOf(pin.date, dates) ?? 0 }];
			}),
		[pins, dates, last, plotWidth],
	);
	const pinGroups = useMemo(() => groupPins(placed, PIN_GAP), [placed]);
	const pinsAt = at === null ? [] : placed.filter((pin) => pin.point === at);

	const range = useChartRange({
		enabled: onSelectRange !== undefined && last > 0,
		last,
		plotWidth,
		onSelect: (from, to) => onSelectRange?.(dates[from] as string, dates[to] as string),
	});
	const picking = range.picking(at);
	const rangeText =
		picking === null
			? null
			: (labels.range ?? ((from: string, to: string) => `${from} – ${to}`))(
					formatDate(dates[picking.from] as string),
					formatDate(dates[picking.to] as string),
				);

	// The series the chart is about goes on top.
	const drawn = useMemo(() => [...series].sort((a, b) => Number(a.emphasis ?? false) - Number(b.emphasis ?? false)), [series]);
	const path = (values: readonly (number | null)[]) => {
		let d = "";
		let pen = false;
		values.forEach((value, i) => {
			if (value === null) {
				pen = false;
				return;
			}
			d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`;
			pen = true;
		});
		return d;
	};
	const lastIndexOf = (values: readonly (number | null)[]) => {
		for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
		return -1;
	};

	/** px from the plot's left edge. */
	const offset = (clientX: number): number => {
		const element = frame.current;
		return element ? clientX - element.getBoundingClientRect().left - PAD.left : 0;
	};
	const nearest = (clientX: number): number | null => {
		if (!frame.current || last < 0) return null;
		return Math.min(last, Math.max(0, Math.round((offset(clientX) / Math.max(1, plotWidth)) * last)));
	};
	const onPointer = (event: PointerEvent<HTMLDivElement>) => setAt(nearest(event.clientX));
	const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
		if (last < 0) return;
		if (range.onKey(event, at)) {
			if (at === null) setAt(last);
			return;
		}
		const step = event.shiftKey ? Math.max(1, Math.round(last / 10)) : 1;
		const from = at ?? last;
		const next: Record<string, number> = {
			ArrowLeft: Math.max(0, from - step),
			ArrowRight: Math.min(last, from + step),
			Home: 0,
			End: last,
		};
		if (event.key === "Escape") setAt(null);
		else if (event.key in next) {
			event.preventDefault();
			setAt(next[event.key] as number);
		}
	};

	const tipLeft = at === null ? 0 : x(at);
	// The table keeps every number reachable without the chart; a long history is thinned to ~24 rows.
	const tableRows = useMemo(() => {
		const every = Math.max(1, Math.ceil(dates.length / 24));
		return dates.map((_, i) => i).filter((i) => i === last || i % every === 0);
	}, [dates, last]);

	if (dates.length === 0 || series.length === 0) return null;

	const valuesAt = (index: number) =>
		series.map((s) => `${s.name} ${s.values[index] === null || s.values[index] === undefined ? "—" : formatValue(s.values[index] as number)}`).join(", ");
	const axisText = (theme: Theme) => ({ ...theme.typography.caption, fill: theme.vars.palette.kosh.ink3, fontVariantNumeric: "tabular-nums" });
	const first = dates[0] as string;
	const latest = dates[last] as string;

	return (
		<Box sx={[{ minWidth: 0, position: "relative" }, ...(Array.isArray(sx) ? sx : [sx])]}>
			{!hideLegend && series.length > 1 && (
				<Box component="ul" sx={{ display: "flex", flexWrap: "wrap", gap: 2, p: 0, m: 0, mb: 1, listStyle: "none" }}>
					{series.map((s) => (
						<Box component="li" key={s.key} sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
							<Box
								aria-hidden
								sx={(theme) => ({ width: 16, height: 3, borderRadius: `${radii.pill}px`, bgcolor: toneColor(theme, s.tone) })}
							/>
							<Typography variant="caption" sx={{ color: "text.secondary", fontWeight: s.emphasis ? 700 : 500 }}>
								{s.name}
							</Typography>
						</Box>
					))}
				</Box>
			)}

			<Box sx={{ position: "relative" }}>
				<Box
					ref={frame}
					role="img"
					aria-label={labels.summary}
					aria-describedby={onSelectRange && labels.selectHint ? hintId : undefined}
					tabIndex={0}
					onPointerMove={(event) => {
						onPointer(event);
						range.onPointerMove(event, offset(event.clientX));
					}}
					onPointerDown={(event) => {
						onPointer(event);
						range.onPointerDown(event, offset(event.clientX));
					}}
					onPointerUp={(event) => range.onPointerUp(event, offset(event.clientX))}
					onPointerCancel={range.cancel}
					onPointerLeave={() => setAt(null)}
					onContextMenu={range.onContextMenu}
					onBlur={() => {
						setAt(null);
						range.cancel();
					}}
					onKeyDown={onKey}
					sx={(theme) => ({
						position: "relative",
						height,
						touchAction: "pan-y",
						outline: "none",
						borderRadius: `${radii.input}px`,
						...(onSelectRange ? { userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } : {}),
						"&:focus-visible": { boxShadow: `0 0 0 2px ${theme.vars.palette.kosh.accent}` },
					})}
				>
					<Box component="svg" width={width} height={height} aria-hidden sx={{ display: "block", overflow: "visible" }}>
						{picking && (
							<RangeShade left={x(picking.from)} right={x(picking.to)} top={PAD.top} height={plotHeight} />
						)}
						{ticks.map((tick) => (
							<g key={tick}>
								<Box
									component="line"
									x1={PAD.left}
									x2={width - PAD.right}
									y1={y(tick)}
									y2={y(tick)}
									sx={(theme) => ({ stroke: theme.vars.palette.kosh.line, strokeWidth: 1 })}
								/>
								<Box component="text" x={PAD.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" sx={axisText}>
									{formatTick(tick)}
								</Box>
							</g>
						))}
						{years.map(({ index, year }) => (
							<Box component="text" key={year} x={x(index)} y={height - 6} textAnchor="middle" sx={axisText}>
								{year}
							</Box>
						))}
						{/* Under a year no new year starts: the first and last day say when instead. */}
						{years.length === 0 && last > 0 && (
							<>
								<Box component="text" x={x(0)} y={height - 6} textAnchor="start" sx={axisText}>
									{formatDate(first)}
								</Box>
								<Box component="text" x={x(last)} y={height - 6} textAnchor="end" sx={axisText}>
									{formatDate(latest)}
								</Box>
							</>
						)}
						{drawn.map((s) => (
							<Box
								component="path"
								key={s.key}
								d={path(s.values)}
								sx={(theme) => ({
									fill: "none",
									stroke: toneColor(theme, s.tone),
									strokeWidth: 2,
									strokeLinejoin: "round",
									strokeLinecap: "round",
								})}
							/>
						))}
						{at !== null && (
							<Box
								component="line"
								x1={x(at)}
								x2={x(at)}
								y1={PAD.top}
								y2={PAD.top + plotHeight}
								sx={(theme) => ({ stroke: theme.vars.palette.kosh.line2, strokeWidth: 1 })}
							/>
						)}
						{drawn.map((s) => {
							// A dot at the day being read, or at the line's end; ringed so crossing lines stay apart.
							const index = at !== null && s.values[at] !== null ? at : lastIndexOf(s.values);
							const value = index >= 0 ? s.values[index] : null;
							if (value === null || value === undefined) return null;
							return (
								<Box
									component="circle"
									key={s.key}
									cx={x(index)}
									cy={y(value)}
									r={4}
									sx={(theme) => ({ fill: toneColor(theme, s.tone), stroke: theme.vars.palette.kosh.surface, strokeWidth: 2 })}
								/>
							);
						})}
					</Box>

					{rangeText !== null && picking !== null && (
						<RangeChip
							left={x(picking.from)}
							right={x(picking.to)}
							top={PAD.top + plotHeight - 30}
							width={width}
							text={rangeText}
						/>
					)}

					{at !== null && (
						<LineChartReadout
							date={dates[at] as string}
							rows={series.map((s) => ({ key: s.key, name: s.name, tone: s.tone, value: s.values[at] }))}
							pins={pinsAt}
							describePin={pins?.describe}
							formatValue={formatValue}
							formatDate={formatDate}
							x={tipLeft}
							width={width}
							top={PAD.top}
						/>
					)}
				</Box>

				{pins && withPins && (
					<PinStrip
						groups={pinGroups}
						pins={pins}
						formatDate={formatDate}
						top={PAD.top + plotHeight + 2}
						width={width}
					/>
				)}
			</Box>

			{onSelectRange && labels.selectHint && (
				<Box id={hintId} sx={visuallyHidden}>
					{labels.selectHint}
				</Box>
			)}
			{/* What the crosshair is on, and the days being picked, for screen readers following with the keys. */}
			<Box aria-live="polite" sx={visuallyHidden}>
				{[
					rangeText,
					at !== null ? `${formatDate(dates[at] as string)}: ${valuesAt(at)}` : null,
					...(pins ? pinsAt.map((pin) => `${formatDate(pin.date)}: ${pins.describe(pin)}`) : []),
				]
					.filter(Boolean)
					.join(". ")}
			</Box>

			<ButtonBase
				aria-expanded={tableOpen}
				aria-controls={tableId}
				onClick={() => setTableOpen((open) => !open)}
				sx={(theme) => ({
					...theme.typography.caption,
					mt: 0.5,
					px: 1,
					minHeight: 32,
					borderRadius: `${radii.pill}px`,
					color: theme.vars.palette.kosh.accentText,
					fontWeight: 600,
					"&:focus-visible": { boxShadow: `0 0 0 2px ${theme.vars.palette.kosh.accent}` },
				})}
			>
				{tableOpen ? labels.hideTable : labels.showTable}
			</ButtonBase>
			<LineChartTable
				id={tableId}
				hidden={!tableOpen}
				dates={dates}
				rows={tableRows}
				series={series}
				dateHeading={labels.date}
				formatValue={formatValue}
				formatDate={formatDate}
				pins={pins && { items: placed, heading: pins.heading, describe: pins.describe }}
			/>
		</Box>
	);
};

// Sizes are strings: in `sx`, the number 1 for a width means 100%.
const visuallyHidden = {
	position: "absolute",
	width: "1px",
	height: "1px",
	margin: "-1px",
	padding: 0,
	border: 0,
	overflow: "hidden",
	clip: "rect(0 0 0 0)",
	clipPath: "inset(50%)",
	whiteSpace: "nowrap",
} as const;
