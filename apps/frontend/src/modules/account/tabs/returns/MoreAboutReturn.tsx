import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { INFO, type Note } from "@frontend/copy/info.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import type { ReactNode } from "react";
import { formatRatio } from "../../account.utils";
import { type RideNote, rideNotes } from "./RideNotes";

const W = ACCOUNT.more;

/** One figure: its name and ⓘ (worked through on this account's own figures), the figure, and "a year" or why there is none yet. */
const Tile = ({
	note,
	ride,
	value,
	unit,
}: {
	note: Note;
	ride?: RideNote;
	value: ReactNode | null;
	unit?: string;
}) => (
	<Stat
		label={
			<>
				{note.title}
				<Explain {...note} here={ride?.here ?? note.here} parts={ride?.parts} />
			</>
		}
		value={value ?? "—"}
		hint={value === null ? W.notYet : unit}
	/>
);

/**
 * The figures behind the headline return, for whoever wants them: how the
 * investments themselves did, and how bumpy the ride was. Each says what it
 * is in its ⓘ, then works it through on this account's own figures, drawn,
 * beside the benchmarks over the very same days.
 */
export const MoreAboutReturn = ({ returns }: { returns: Returns }) => {
	const { volatility, sharpe, sortino, maxDrawdown } = returns.risk;
	const ride = rideNotes(returns);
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
					ride={ride.twr}
					value={returns.twr === null ? null : <Percent value={returns.twr} tone="auto" />}
					unit={W.aYear}
				/>
				<Tile
					note={INFO.volatility}
					ride={ride.volatility}
					value={volatility === null ? null : <Percent value={volatility} />}
					unit={W.aYear}
				/>
				<Tile note={INFO.sharpe} ride={ride.sharpe} value={ratio(sharpe)} />
				<Tile note={INFO.sortino} ride={ride.sortino} value={ratio(sortino)} />
				<Tile
					note={{
						...INFO.maxDrawdown,
						here:
							maxDrawdown === null
								? undefined
								: INFO.maxDrawdown.hereFor(formatDate(maxDrawdown.peak), formatDate(maxDrawdown.trough)),
					}}
					ride={ride.fall}
					// A fall, said as one: "−18.8%", in the colour of a loss.
					value={maxDrawdown === null ? null : <Percent value={-Math.abs(maxDrawdown.fall)} tone="auto" />}
				/>
			</Box>
		</SectionCard>
	);
};
