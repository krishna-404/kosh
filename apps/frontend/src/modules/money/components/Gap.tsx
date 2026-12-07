import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Percent } from "@connected-repo/ui-mui/kosh/Money";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { MONEY } from "@frontend/copy/money.copy";
import type { ComponentProps } from "react";

type BoxSx = ComponentProps<typeof Box>["sx"];

interface GapProps {
	/** Points ahead (above zero) or behind the baseline, as a fraction: −0.017 is 1.7 pts behind. */
	value: number | null;
	/** Large, as a headline figure. */
	figure?: boolean;
	/** The word under the figure instead of beside it, for a narrow column. */
	stacked?: boolean;
	sx?: BoxSx;
}

/**
 * A gap to the baseline with its direction in words: "1.7 pts behind". The
 * colour follows the word, never carries it alone (docs/kosh/07-voice.md).
 */
export const Gap = ({ value, figure, stacked, sx }: GapProps) => {
	const behind = value !== null && value < 0;
	const tone = value === null ? "plain" : behind ? "neg" : "pos";
	return (
		<Box
			component="span"
			sx={[
				stacked
					? { display: "inline-flex", flexDirection: "column", alignItems: "flex-end", lineHeight: 1.2 }
					: // A large figure puts its word on the next line when there is no room beside it.
						{ display: "inline-flex", alignItems: "baseline", columnGap: 0.5, flexWrap: figure ? "wrap" : "nowrap" },
				...(Array.isArray(sx) ? sx : [sx]),
			]}
		>
			<Percent
				value={value === null ? null : Math.abs(value)}
				suffix=" pts"
				tone={tone}
				figure={figure}
				sx={figure ? undefined : { fontWeight: "inherit" }}
			/>
			{value !== null && (
				<Typography
					component="span"
					variant={figure ? "subtitle1" : "inherit"}
					sx={(theme) => ({
						fontWeight: figure ? 600 : "inherit",
						fontSize: stacked ? "0.75rem" : undefined,
						color: behind ? theme.vars.palette.kosh.neg : theme.vars.palette.kosh.pos,
					})}
				>
					{behind ? MONEY.behind : MONEY.ahead}
				</Typography>
			)}
		</Box>
	);
};
