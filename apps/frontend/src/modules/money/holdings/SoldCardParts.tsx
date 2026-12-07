import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { type BarColor, ProgressTrack } from "@connected-repo/ui-mui/kosh/Bars";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { ReactNode } from "react";
import { inkOf, type Lean } from "./sold.utils";

/**
 * The pieces both Sold cards are made of: the answer, two bars from the
 * same start, and how many scripts went each way.
 */

/** A card's answer ("₹1,150 ahead of NIFTY"), in the colour of its news, with its ⓘ. */
export const Headline = ({ lean, children, info }: { lean: Lean | null; children: ReactNode; info: ReactNode }) => (
	<Typography
		variant="h2"
		component="p"
		sx={(theme) => ({ m: 0, color: theme.vars.palette.kosh[inkOf(lean)] })}
	>
		{children}
		{info}
	</Typography>
);

interface PairRow {
	label: string;
	/** What it came to, in rupees. */
	amount: number;
	/** Its change on the shared start: 0.12 is up 12%. */
	change: number | null;
	color: BarColor;
	/** The row that is what really happened, in bold. */
	emphasis?: boolean;
}

/**
 * Two bars on one scale that start from the same money (said above them),
 * each with what it came to and its change. Name and figures sit over the
 * bar, so a narrow card never cuts a name short.
 */
export const Pair = ({ from, rows }: { from: string; rows: readonly [PairRow, PairRow] }) => {
	const longest = Math.max(rows[0].amount, rows[1].amount, 0);
	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
			<Typography variant="caption" component="p" sx={{ m: 0, color: "text.secondary" }}>
				{from}
			</Typography>
			{rows.map((row) => (
				<Box key={row.label} sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
					<Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
						<Typography
							variant="body2"
							component="span"
							sx={{ flex: 1, minWidth: 0, fontWeight: row.emphasis ? 700 : 500, color: "text.primary" }}
						>
							{row.label}
						</Typography>
						<Money
							value={row.amount}
							notation="compact"
							sx={{ fontSize: "0.875rem", fontWeight: row.emphasis ? 700 : 500 }}
						/>
						<Percent
							value={row.change}
							sign="always"
							sx={{ fontSize: "0.8125rem", color: "text.secondary", minWidth: 52, textAlign: "right" }}
						/>
					</Box>
					<ProgressTrack
						value={longest > 0 ? Math.max(0, row.amount) / longest : 0}
						color={row.color}
						ariaLabel={row.label}
					/>
				</Box>
			))}
		</Box>
	);
};

/** "3 scripts sold well", after a dot in the colour of that side. */
export const Count = ({ tone, words }: { tone: "pos" | "neg"; words: string }) => (
	<Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
		<Box
			aria-hidden
			sx={(theme) => ({ width: 10, height: 10, borderRadius: "50%", bgcolor: theme.vars.palette.kosh[tone] })}
		/>
		<Typography variant="body2" component="span" sx={{ color: "text.primary", fontWeight: 600 }}>
			{words}
		</Typography>
	</Box>
);

/** The counts under a card's bars, set off by a rule. */
export const Counts = ({ children }: { children: ReactNode }) => (
	<Box
		sx={(theme) => ({
			display: "flex",
			flexWrap: "wrap",
			alignItems: "center",
			columnGap: 2.5,
			rowGap: 1,
			pt: 1.5,
			borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
		})}
	>
		{children}
	</Box>
);

/** What a card leaves out, in small print under it. */
export const LeftOut = ({ children }: { children: ReactNode }) => (
	<Typography variant="caption" component="p" sx={{ m: 0, mt: 1.5, color: "text.secondary" }}>
		{children}
	</Typography>
);
