import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type {
	MovePeriod,
	Moves,
} from "@connected-repo/zod-schemas/kosh/moves.zod";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import type { ReactNode, } from "react";
import { useBaseline } from "../baseline.queries";
import { Explain } from "../components/Explain";
import { Gap } from "../components/Gap";
import { useSpan } from "../view.queries";
import { spanWords } from "./moves.utils";
import { staleSx } from "./overview.utils";

const WORDS = OVERVIEW.recentMoves;

interface RecentMovesCardProps {
	moves: Moves | undefined;
	isPending: boolean;
	/** What to say when the moves could not be loaded; null when they were. */
	failed: string | null;
	onRetry: () => void;
	/** These are still the moves of the selection being left. */
	stale: boolean;
	phone: boolean;
}

/** One figure with its label above it. */
const Figure = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
	<Box sx={{ display: "flex", flexDirection: "column", gap: 0.25, minWidth: 0 }}>
		<Typography variant="caption" component="div" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
			{label}
		</Typography>
		{children}
	</Box>
);

/**
 * How it moved over the header's period (or the days picked on a chart):
 * what the person made or lost and their time-weighted return against the
 * baseline over the same days. Each script against the baseline is in the
 * ahead and behind cards (`ScriptLists`), so it is not listed again here.
 * Words follow docs/kosh/07-voice.md.
 */
export const RecentMovesCard = ({ moves, isPending, failed, onRetry, stale, phone }: RecentMovesCardProps) => {
	const baseline = useBaseline();
	const span = useSpan();
	// The header's period, or the days picked on a chart.
	const chosen: MovePeriod = span.range ? "range" : span.period;

	if (failed)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={onRetry}>
						{MONEY.retry}
					</Button>
				}
			>
				{failed}
			</Banner>
		);
	if (isPending || !moves) return <Skeleton variant="rounded" height={320} sx={{ borderRadius: 2.5 }} />;
	if (moves.empty) return null;

	const period = moves.periods.find((p) => p.period === chosen);
	const change = Number(period?.portfolio.change ?? 0);
	const lost = change < 0;

	return (
		<Box aria-busy={stale} sx={staleSx(stale)}>
		<SectionCard
			padding="none"
			title={WORDS.title}
			subtitle={period ? spanWords(period) : undefined}
		>
			{!period ? (
				<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
					{WORDS.noMarket(baseline.name)}
				</Typography>
			) : (
				<>
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: phone ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, max-content))",
							columnGap: 4,
							rowGap: 1.5,
							px: 2.5,
							pb: 2,
						}}
					>
						<Figure label={WORDS.made(lost)}>
							<Money value={Math.abs(change)} tone={lost ? "neg" : "pos"} figure />
						</Figure>
						<Figure label={WORDS.yourReturn}>
							<Percent value={period.portfolio.move} sign="always" tone="auto" figure />
						</Figure>
						<Figure label={WORDS.baseline(baseline.name)}>
							<Percent value={period.baseline} sign="always" figure />
						</Figure>
						<Figure
							label={
								<>
									{WORDS.against(baseline.name)}
									<Explain {...INFO.recentGap(baseline.words)} />
								</>
							}
						>
							<Gap value={period.portfolio.versus} figure />
						</Figure>
					</Box>
					<Typography variant="caption" component="p" sx={{ px: 2.5, pb: 1.5, m: 0 }}>
						{WORDS.notCounted}
					</Typography>
				</>
			)}
		</SectionCard>
		</Box>
	);
};
