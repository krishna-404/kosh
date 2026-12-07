import Box from "@mui/material/Box";
import type { Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { radii } from "../theme/tokens";
import { type ChartPin, PinGlyph } from "./LineChartPins";

/** Which token colours a line. The order is fixed: a series keeps its colour whatever else is shown. */
export type SeriesTone = "you" | "nifty" | "gold" | "alt";

export const toneColor = (theme: Theme, tone: SeriesTone): string => {
	const k = theme.vars.palette.kosh;
	return { you: k.seriesYou, nifty: k.seriesNifty, gold: k.seriesGold, alt: k.seriesAlt }[tone];
};

interface ReadoutProps {
	/** The day being read. */
	date: string;
	rows: readonly { key: string; name: string; tone: SeriesTone; value: number | null | undefined }[];
	/** Money that went in or out on the days this point stands for. */
	pins: readonly ChartPin[];
	describePin?: (pin: ChartPin) => string;
	formatValue: (value: number) => string;
	formatDate: (isoDate: string) => string;
	/** The crosshair's x; the readout sits beside it, on the side with room. */
	x: number;
	width: number;
	top: number;
}

/** What the crosshair is on: the day, every series' value there, and money moved that day. */
export const LineChartReadout = ({ date, rows, pins, describePin, formatValue, formatDate, x, width, top }: ReadoutProps) => {
	const onLeft = x > width * 0.6;
	return (
		<Box
			aria-hidden
			sx={(theme) => ({
				position: "absolute",
				top,
				left: onLeft ? undefined : x + 10,
				right: onLeft ? width - x + 10 : undefined,
				minWidth: 150,
				px: 1.25,
				py: 1,
				borderRadius: `${radii.input}px`,
				bgcolor: theme.vars.palette.kosh.surface,
				border: `1px solid ${theme.vars.palette.kosh.line}`,
				boxShadow: theme.vars.palette.kosh.shadowPop,
				pointerEvents: "none",
				zIndex: 1,
			})}
		>
			<Typography variant="caption" sx={{ display: "block", color: "text.secondary", mb: 0.5 }}>
				{formatDate(date)}
			</Typography>
			{rows.map((row) => (
				<Box key={row.key} sx={{ display: "flex", alignItems: "center", gap: 0.75, py: 0.125 }}>
					<Box sx={(theme) => ({ width: 12, height: 3, borderRadius: `${radii.pill}px`, bgcolor: toneColor(theme, row.tone), flex: "none" })} />
					<Typography variant="numeric" sx={{ fontWeight: 700, color: "text.primary" }}>
						{row.value === null || row.value === undefined ? "—" : formatValue(row.value)}
					</Typography>
					<Typography variant="caption" noWrap sx={{ color: "text.secondary" }}>
						{row.name}
					</Typography>
				</Box>
			))}
			{describePin &&
				pins.map((pin) => (
					<Box key={pin.date} sx={{ display: "flex", alignItems: "center", gap: 0.75, pt: 0.5 }}>
						<PinGlyph amount={pin.amount} event={pin.event} />
						<Typography variant="caption" sx={{ color: "text.primary", fontWeight: 600 }}>
							{/* A sampled point stands for several days: say which one. */}
							{pin.date === date ? describePin(pin) : `${formatDate(pin.date)}: ${describePin(pin)}`}
						</Typography>
					</Box>
				))}
		</Box>
	);
};
