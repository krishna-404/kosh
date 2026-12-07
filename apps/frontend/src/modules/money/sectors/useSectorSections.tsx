import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Holding, Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { Sector } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { type ReactNode, useMemo } from "react";
import { useBaseline } from "../baseline.queries";
import type { HoldingSection } from "../holdings/HoldingsTable";
import { useSectors } from "../money.queries";
import { spanWords } from "../overview/moves.utils";
import type { Span } from "../span";
import { Against, SectorAgainst } from "./Against";
import { groupBySector, indexGaps } from "./sector_groups.utils";

interface SectorSections {
	/** Null while one row per share is shown. */
	sections: HoldingSection[] | undefined;
	noteOf: ((holding: Holding) => ReactNode) | undefined;
	/** Over what days the sectors' figures are: "This month, compared with the close on 6 Nov 2026". */
	caption: string | undefined;
	isPlaceholderData: boolean;
}

/**
 * Holdings by sector: the rows shown, under their sectors' headings (value,
 * price change over the header's period, against the sector's index and the
 * main baseline), each share with one line against its sector's index.
 */
export const useSectorSections = (rows: readonly Holding[], scope: Scope, span: Span, on: boolean): SectorSections => {
	const baseline = useBaseline();
	const sectors = useSectors(scope, span, on);
	const data = sectors.data;
	return useMemo(() => {
		if (!on) return { sections: undefined, noteOf: undefined, caption: undefined, isPlaceholderData: false };
		const gaps = indexGaps(data);
		return {
			sections: groupBySector(rows, data).map((group) => ({
				key: group.sector ?? "",
				header: <SectorHeading name={group.sector} figures={group.figures} baseline={baseline.name} />,
				rows: group.rows,
			})),
			noteOf: (holding: Holding) => {
				const gap = gaps.get(holding.instrumentId);
				return gap ? <Against name={gap.name} value={gap.versus} /> : null;
			},
			caption:
				data?.from && data.to ? spanWords({ period: data.period, from: data.from, to: data.to }) : undefined,
			isPlaceholderData: sectors.isPlaceholderData,
		};
	}, [on, rows, data, baseline.name, sectors.isPlaceholderData]);
};

interface SectorHeadingProps {
	name: string | null;
	figures: Sector | null;
	baseline: string;
}

/** A sector's heading: its name, value and price change, then one line against its index and the baseline. */
const SectorHeading = ({ name, figures, baseline }: SectorHeadingProps) => (
	<Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
		<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1 }}>
			<Typography variant="subtitle2" component="h3" sx={{ m: 0 }}>
				{name ?? SECTORS.notKnown}
			</Typography>
			{figures && (
				<Typography variant="caption" component="span">
					<Money value={figures.value} sx={{ fontSize: "inherit", color: "inherit" }} /> · {SECTORS.moveWord}{" "}
					<Percent value={figures.move} sign="always" sx={{ fontSize: "inherit" }} />
				</Typography>
			)}
		</Box>
		{figures && (
			<Typography variant="caption" component="div">
				<SectorAgainst figures={figures} baseline={baseline} />
			</Typography>
		)}
	</Box>
);
