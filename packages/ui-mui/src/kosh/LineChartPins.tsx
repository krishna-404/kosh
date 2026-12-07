import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import type { Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { radii } from "../theme/tokens";
import type { PinGroup } from "./line-chart-geometry";

/** A day money went in or out, or something else happened, as `LineChart` draws it under the plot. */
export interface ChartPin {
	/** ISO date (YYYY-MM-DD). */
	date: string;
	/** Net that day: + put in, − taken out. */
	amount: number;
	/** How many movements it adds up (several on one day are netted). */
	count: number;
	/** No money moved: something happened (a split, a bonus), drawn as a diamond. */
	event?: boolean;
}

/** The pins and their words: the chart has none of its own. */
export interface ChartPins {
	items: readonly ChartPin[];
	/** One pin in words, without its date: "₹50,000 put in". */
	describe: (pin: ChartPin) => string;
	/** What the pins are, for a group of them and the table: "Money you put in or took out". */
	heading: string;
	/** After the first few in a group: "and 12 more". */
	more: (count: number) => string;
}

/** A pin with where it is drawn and the chart point whose reading holds it. */
export interface PlacedPin extends ChartPin {
	x: number;
	point: number;
}

/** Height of the strip the pins sit in, under the plot. */
export const PIN_STRIP = 22;
/** Pins closer than this many px are drawn as one group. */
export const PIN_GAP = 18;
/** A group's readout lists this many, then says how many more. */
const LISTED = 6;

/** In points up, out points down: the direction says which, not the colour. Anything else is a diamond. */
export const PinGlyph = ({ amount, event, size = 12 }: { amount: number; event?: boolean; size?: number }) => (
	<Box
		component="svg"
		viewBox="0 0 12 12"
		width={size}
		height={size}
		aria-hidden
		sx={{ display: "block", flex: "none", overflow: "visible" }}
	>
		<Box
			component="polygon"
			points={event ? "6,0.5 11.5,6 6,11.5 0.5,6" : amount >= 0 ? "6,1 11.5,10.5 0.5,10.5" : "0.5,1.5 11.5,1.5 6,11"}
			sx={(theme: Theme) => ({
				fill: event
					? theme.vars.palette.kosh.sun
					: amount >= 0
						? theme.vars.palette.kosh.accent
						: theme.vars.palette.kosh.ink2,
				stroke: theme.vars.palette.kosh.surface,
				strokeWidth: 1,
				strokeLinejoin: "round",
			})}
		/>
	</Box>
);

/** Several pins as one: a ring with how many it holds. */
const GroupGlyph = ({ count }: { count: number }) => (
	<Box
		aria-hidden
		sx={(theme) => ({
			minWidth: 16,
			height: 16,
			px: "3px",
			borderRadius: `${radii.pill}px`,
			border: `1.5px solid ${theme.vars.palette.kosh.ink2}`,
			bgcolor: theme.vars.palette.kosh.surface,
			color: theme.vars.palette.kosh.ink,
			fontSize: 10,
			fontWeight: 700,
			lineHeight: "13px",
			textAlign: "center",
			fontVariantNumeric: "tabular-nums",
		})}
	>
		{count}
	</Box>
);

interface PinStripProps {
	groups: readonly PinGroup<PlacedPin>[];
	pins: ChartPins;
	formatDate: (isoDate: string) => string;
	/** Where the strip starts, from the top of the chart's frame. */
	top: number;
	width: number;
}

/**
 * The pins under the plot, each a button: hover, focus or tap shows what went
 * in or out. One tab stop for the whole strip; the arrow keys go from pin to
 * pin, Escape puts the readout away.
 */
export const PinStrip = ({ groups, pins, formatDate, top, width }: PinStripProps) => {
	const [focusIndex, setFocusIndex] = useState(0);
	const [hovered, setHovered] = useState<number | null>(null);
	const [focused, setFocused] = useState<number | null>(null);
	const [tapped, setTapped] = useState<number | null>(null);
	const [quiet, setQuiet] = useState(false);
	const strip = useRef<HTMLDivElement>(null);
	const buttons = useRef<(HTMLButtonElement | null)[]>([]);

	// A tap shows a pin until the next tap anywhere else.
	useEffect(() => {
		if (tapped === null) return;
		const away = (event: globalThis.PointerEvent) => {
			if (!(event.target instanceof Node) || !strip.current?.contains(event.target)) setTapped(null);
		};
		document.addEventListener("pointerdown", away);
		return () => document.removeEventListener("pointerdown", away);
	}, [tapped]);

	const roving = Math.min(focusIndex, Math.max(0, groups.length - 1));
	const active = quiet ? null : (hovered ?? focused ?? tapped);
	const shown = active === null ? undefined : groups[active];

	const line = (pin: ChartPin) => `${formatDate(pin.date)}: ${pins.describe(pin)}`;
	const name = (group: PinGroup<PlacedPin>) =>
		group.members.length === 1
			? line(group.members[0] as PlacedPin)
			: `${pins.heading}: ${group.members.map(line).join("; ")}`;

	const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
		const last = groups.length - 1;
		const next: Record<string, number> = {
			ArrowLeft: Math.max(0, roving - 1),
			ArrowRight: Math.min(last, roving + 1),
			Home: 0,
			End: last,
		};
		if (event.key === "Escape" && active !== null) {
			event.stopPropagation();
			setQuiet(true);
			setTapped(null);
		} else if (event.key in next) {
			event.preventDefault();
			const to = next[event.key] as number;
			setFocusIndex(to);
			setQuiet(false);
			buttons.current[to]?.focus();
		}
	};

	if (groups.length === 0) return null;
	const tipOnLeft = shown !== undefined && shown.x > width * 0.6;

	return (
		<Box
			ref={strip}
			role="group"
			aria-label={pins.heading}
			onKeyDown={onKey}
			sx={{ position: "absolute", left: 0, top, width, height: PIN_STRIP }}
		>
			{groups.map((group, index) => {
				const single = group.members.length === 1 ? group.members[0] : undefined;
				return (
					<ButtonBase
						key={`${group.members[0]?.date}:${group.members.length}`}
						ref={(element) => {
							buttons.current[index] = element;
						}}
						tabIndex={index === roving ? 0 : -1}
						aria-label={name(group)}
						onPointerEnter={(event) => event.pointerType !== "touch" && setHovered(index)}
						onPointerLeave={(event) => event.pointerType !== "touch" && setHovered(null)}
						onFocus={() => {
							setFocusIndex(index);
							setFocused(index);
							setQuiet(false);
						}}
						onBlur={() => setFocused(null)}
						onClick={() => {
							setQuiet(false);
							setTapped((now) => (now === index ? null : index));
						}}
						sx={(theme) => ({
							position: "absolute",
							left: group.x - PIN_GAP / 2,
							top: 0,
							width: PIN_GAP,
							height: PIN_STRIP,
							borderRadius: `${radii.input}px`,
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
							"&:hover, &.Mui-focusVisible": { bgcolor: theme.vars.palette.kosh.surface2 },
							"&.Mui-focusVisible": { boxShadow: `0 0 0 2px ${theme.vars.palette.kosh.accent}` },
						})}
					>
						{single ? <PinGlyph amount={single.amount} event={single.event} /> : <GroupGlyph count={group.members.length} />}
					</ButtonBase>
				);
			})}

			{shown && (
				<Box
					aria-hidden
					sx={(theme) => ({
						position: "absolute",
						bottom: PIN_STRIP + 6,
						left: tipOnLeft ? undefined : Math.max(0, shown.x - 16),
						right: tipOnLeft ? Math.max(0, width - shown.x - 16) : undefined,
						minWidth: 170,
						maxWidth: 300,
						px: 1.25,
						py: 1,
						borderRadius: `${radii.input}px`,
						bgcolor: theme.vars.palette.kosh.surface,
						border: `1px solid ${theme.vars.palette.kosh.line}`,
						boxShadow: theme.vars.palette.kosh.shadowPop,
						pointerEvents: "none",
						zIndex: 2,
					})}
				>
					{shown.members.length > 1 && (
						<Typography variant="caption" sx={{ display: "block", color: "text.secondary", mb: 0.5 }}>
							{pins.heading}
						</Typography>
					)}
					{shown.members.slice(0, LISTED).map((pin) => (
						<Box key={pin.date} sx={{ display: "flex", alignItems: "center", gap: 0.75, py: 0.125 }}>
							<PinGlyph amount={pin.amount} event={pin.event} />
							<Typography variant="caption" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
								{formatDate(pin.date)}
							</Typography>
							<Typography variant="caption" sx={{ color: "text.primary", fontWeight: 600 }}>
								{pins.describe(pin)}
							</Typography>
						</Box>
					))}
					{shown.members.length > LISTED && (
						<Typography variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.25 }}>
							{pins.more(shown.members.length - LISTED)}
						</Typography>
					)}
				</Box>
			)}
		</Box>
	);
};
