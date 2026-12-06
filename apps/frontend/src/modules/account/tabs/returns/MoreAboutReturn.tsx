import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { INFO } from "@frontend/copy/info.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import type { ReactNode } from "react";
import { formatRatio } from "../../account.utils";

const W = ACCOUNT.more;

/** One figure: its name and ⓘ, the figure, and "a year" or why there is none yet. */
const Tile = ({ note, value, unit }: { note: { title: string; body: string }; value: ReactNode | null; unit?: string }) => (
	<Stat
		label={
			<>
				{note.title}
				<Explain {...note} />
			</>
		}
		value={value ?? "—"}
		hint={value === null ? W.notYet : unit}
	/>
);

/**
 * The figures behind the headline return, for whoever wants them: how the
 * investments themselves did, and how bumpy the ride was. Each says what it
 * is in its ⓘ.
 */
export const MoreAboutReturn = ({ returns }: { returns: Returns }) => {
	const { volatility, sharpe, sortino, maxDrawdown } = returns.risk;
	const ratio = (value: number | null) =>
		value === null ? null : <Typography variant="numeric">{formatRatio(value)}</Typography>;
	return (
		<SectionCard title={W.title}>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: {
						xs: "repeat(2, minmax(0, 1fr))",
						sm: "repeat(3, minmax(0, 1fr))",
					},
					gap: { xs: 2.5, lg: 3 },
				}}
			>
				<Tile
					note={INFO.twr}
					value={returns.twr === null ? null : <Percent value={returns.twr} tone="auto" />}
					unit={W.aYear}
				/>
				<Tile
					note={INFO.volatility}
					value={volatility === null ? null : <Percent value={volatility} />}
					unit={W.aYear}
				/>
				<Tile note={INFO.sharpe} value={ratio(sharpe)} />
				<Tile note={INFO.sortino} value={ratio(sortino)} />
				<Tile
					note={{
						title: INFO.maxDrawdown.title,
						body:
							maxDrawdown === null
								? INFO.maxDrawdown.body
								: INFO.maxDrawdown.bodyDates(formatDate(maxDrawdown.peak), formatDate(maxDrawdown.trough)),
					}}
					// A fall, said as one: "−18.8%", in the colour of a loss.
					value={maxDrawdown === null ? null : <Percent value={-Math.abs(maxDrawdown.fall)} tone="auto" />}
				/>
			</Box>
		</SectionCard>
	);
};
