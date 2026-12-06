import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconFilter, IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { HOLDINGS } from "@frontend/copy/holdings.copy";
import { useBaseline } from "../baseline.queries";
import type { AssetClass, StandingFilter } from "./holdings.utils";

// What the list shows in place of its rows: while the first figures load,
// and when a filter leaves nothing.

interface NothingMatchesProps {
	filter: StandingFilter;
	kind: AssetClass | "all";
	/** Whether any script could be compared with the baseline at all. */
	anyCompared: boolean;
	onShowAll: () => void;
}

/** A filter that leaves no rows says what that means, and offers the way back. */
export const NothingMatches = ({ filter, kind, anyCompared, onShowAll }: NothingMatchesProps) => {
	const b = useBaseline().short;
	const back = (
		<Button variant="outlined" onClick={onShowAll}>
			{HOLDINGS.showAllScripts}
		</Button>
	);
	if (!anyCompared)
		return (
			<EmptyState icon={<IconFilter />} title={HOLDINGS.noneCompared(b).title} actions={back}>
				{HOLDINGS.noneCompared(b).body}
			</EmptyState>
		);
	if (kind !== "all" && filter !== "all")
		return (
			<EmptyState icon={<IconFilter />} title={HOLDINGS.noneOfKind.title} actions={back}>
				{HOLDINGS.noneOfKind[filter](kind, b)}
			</EmptyState>
		);
	const words = filter === "ahead" ? HOLDINGS.noneAhead(b) : HOLDINGS.noneBehind(b);
	return (
		<EmptyState icon={filter === "ahead" ? <IconFilter /> : <IconTrend />} title={words.title} actions={back}>
			{words.body}
		</EmptyState>
	);
};

/** The page's shape while the first figures load. */
export const HoldingsSkeleton = () => (
	<>
		<Skeleton variant="rounded" sx={{ height: { xs: 104, md: 96 }, borderRadius: 2.5 }} />
		<Skeleton variant="rounded" sx={{ height: 44, width: { xs: "100%", md: 320 }, borderRadius: 6 }} />
		<Skeleton variant="rounded" sx={{ height: { xs: 420, md: 520 }, borderRadius: 2.5 }} />
	</>
);
