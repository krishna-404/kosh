import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { INFO } from "@frontend/copy/info.copy";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { Explain } from "../components/Explain";
import { useSectors } from "../money.queries";
import { spanWords } from "../overview/moves.utils";
import { useSpan } from "../view.queries";
import { Against } from "./Against";

/**
 * A script's page: one line naming the sector the share is in and, where the
 * sector has an index, how the share did against it over the header's period.
 * Nothing when the share is in no sector (or not held now).
 */
export const ScriptSector = ({ instrumentId, scope }: { instrumentId: string; scope: Scope }) => {
	const sectors = useSectors(scope, useSpan());
	const data = sectors.data;
	const sector = data?.sectors.find((s) => s.scripts.some((script) => script.instrumentId === instrumentId));
	const script = sector?.scripts.find((s) => s.instrumentId === instrumentId);
	if (!data || !sector?.sector || !script) return null;
	const span = data.from && data.to ? spanWords({ period: data.period, from: data.from, to: data.to }) : null;
	return (
		<Typography variant="body2" component="div" sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 0.75, rowGap: 0.25 }}>
			<span>{SECTORS.inSector(sector.sector)}</span>
			{sector.index && span && (
				<>
					<Against name={SECTORS.indexName(sector.index)} value={script.versusIndex} />
					<Box component="span" sx={{ color: "text.secondary" }}>
						{span}
					</Box>
					<Explain {...INFO.sectorIndex} />
				</>
			)}
		</Typography>
	);
};
