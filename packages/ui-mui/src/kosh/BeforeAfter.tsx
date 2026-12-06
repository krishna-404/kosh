import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { IconChevronRight } from "./icons";

interface BeforeAfterProps {
	/** What there was ("100 shares"). */
	before: ReactNode;
	/** What there is now ("200 shares"). */
	after: ReactNode;
	/** Said between the two to a screen reader, where the arrow is ("became"). */
	joiner: string;
	sx?: SxProps<Theme>;
}

const chip = (theme: Theme, strong: boolean) => ({
	display: "inline-flex",
	alignItems: "center",
	minHeight: 26,
	px: 1,
	borderRadius: "8px",
	fontSize: "0.8125rem",
	fontWeight: 700,
	fontVariantNumeric: "tabular-nums",
	whiteSpace: "nowrap" as const,
	color: theme.vars.palette.kosh.ink,
	bgcolor: strong ? theme.vars.palette.kosh.accentSoft : theme.vars.palette.kosh.surface2,
});

/**
 * A change at a glance: what there was, an arrow, what there is now — a
 * bonus's "100 shares → 200 shares". The new state is tinted, so the eye
 * lands on it. Presentational: words arrive ready to show.
 */
export const BeforeAfter = ({ before, after, joiner, sx }: BeforeAfterProps) => (
	<Box
		component="span"
		sx={[
			{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 0.5 },
			...(Array.isArray(sx) ? sx : [sx]),
		]}
	>
		<Box component="span" sx={(theme) => chip(theme, false)}>
			{before}
		</Box>
		<IconChevronRight aria-hidden sx={(theme) => ({ fontSize: 18, color: theme.vars.palette.kosh.ink3 })} />
		<Box
			component="span"
			// Visually hidden, read aloud. (In sx a bare 1 would mean 100%, so the sizes are in px.)
			sx={{
				position: "absolute",
				width: "1px",
				height: "1px",
				overflow: "hidden",
				clip: "rect(0 0 0 0)",
				whiteSpace: "nowrap",
			}}
		>
			{` ${joiner} `}
		</Box>
		<Box component="span" sx={(theme) => chip(theme, true)}>
			{after}
		</Box>
	</Box>
);
