import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sector } from "@connected-repo/zod-schemas/kosh/sectors.zod";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { Gap } from "../components/Gap";

/** "Against NIFTY IT: 3.9 pts ahead" — what a figure is set against, then the gap in words. */
export const Against = ({ name, value }: { name: string; value: number | null }) => (
	<Box component="span" sx={{ display: "inline-flex", alignItems: "baseline", columnGap: 0.5, flexWrap: "wrap" }}>
		<span>{SECTORS.against(name)}</span>
		<Gap value={value} sx={{ fontWeight: 600 }} />
	</Box>
);

interface SectorAgainstProps {
	figures: Pick<Sector, "versus" | "index">;
	/** The main baseline's name, from `useBaseline()`; left out where a column beside already shows it. */
	baseline?: string;
	/** Name the fund the index is followed through ("NIFTY IT (through …)"); the index alone otherwise. */
	through?: boolean;
}

/**
 * One line: the sector against its own index (when it has one), then against
 * the main baseline, each with its own figure.
 */
export const SectorAgainst = ({ figures, baseline, through = false }: SectorAgainstProps) => {
	const index = figures.index;
	if (!index && baseline === undefined) return null;
	return (
		<Box component="span" sx={{ display: "inline-flex", flexWrap: "wrap", columnGap: 1, rowGap: 0.25 }}>
			{index && <Against name={through ? SECTORS.indexName(index) : index.name} value={index.versus} />}
			{index && baseline !== undefined && <span aria-hidden>·</span>}
			{baseline !== undefined && <Against name={baseline} value={figures.versus} />}
		</Box>
	);
};
