import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate, formatWhen } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconLock } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Feeds } from "@connected-repo/zod-schemas/kosh/feeds.zod";
import { Page } from "@frontend/components/layout/Page";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { FEEDS } from "@frontend/copy/feeds.copy";
import { NAV, ROUTES } from "@frontend/copy/nav.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import { useFeeds } from "../feeds.queries";
import { useCanReview } from "../review.queries";
import { isRefused } from "../review.utils";

type Source = Feeds["sources"][number];

const dayOrNone = (day: string | null): string => (day === null ? FEEDS.none : formatDate(day));

const SourceRow = ({ source }: { source: Source }) => {
	const when = source.ok
		? source.lastOkAt === null
			? FEEDS.neverOk
			: FEEDS.lastOk(formatWhen(source.lastOkAt))
		: [
				source.failingSince === null ? null : FEEDS.since(formatWhen(source.failingSince)),
				source.lastOkAt === null ? FEEDS.neverOk : FEEDS.lastOk(formatWhen(source.lastOkAt)),
			]
				.filter((part) => part !== null)
				.join(" · ");
	return (
		<Box component="li" sx={{ px: 2, py: 1.25, display: "flex", gap: 1.5, alignItems: "flex-start" }}>
			<Box sx={{ flex: 1, minWidth: 0 }}>
				<Typography component="div" variant="subtitle2">
					{source.name}
				</Typography>
				<Typography component="div" variant="caption">
					{FEEDS.kinds[source.kind]} · {when} · {FEEDS.checked(formatWhen(source.lastCheckedAt))}
				</Typography>
				{!source.ok && source.lastError && (
					<Typography
						component="div"
						variant="body2"
						sx={{ mt: 0.5, overflowWrap: "anywhere", fontFamily: "monospace", fontSize: 12 }}
					>
						{source.lastError}
					</Typography>
				)}
			</Box>
			<Tag tone={source.ok ? "neutral" : "bad"}>
				{source.ok ? FEEDS.ok : FEEDS.failing(source.failures)}
			</Tag>
		</Box>
	);
};

const FeedsBody = ({ feeds }: { feeds: Feeds }) => (
	<>
		<SectionCard title={FEEDS.pricesTitle}>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" },
					gap: 2,
				}}
			>
				<Stat label={FEEDS.nse} value={dayOrNone(feeds.prices.nseThrough)} />
				<Stat
					label={FEEDS.bse}
					value={feeds.prices.bseInUse ? dayOrNone(feeds.prices.bseThrough) : "—"}
					hint={feeds.prices.bseInUse ? undefined : FEEDS.bseUnused}
				/>
				<Stat label={FEEDS.funds} value={dayOrNone(feeds.prices.fundsThrough)} />
			</Box>
		</SectionCard>

		<SectionCard title={FEEDS.sourcesTitle} padding="none">
			{feeds.sources.length === 0 ? (
				<Typography variant="body2" sx={{ px: 2, pb: 2 }}>
					{FEEDS.sourcesEmpty}
				</Typography>
			) : (
				<Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
					{feeds.sources.map((source) => (
						<SourceRow key={source.source} source={source} />
					))}
				</Box>
			)}
		</SectionCard>

		<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
			<SectionCard
				title={FEEDS.unpricedTitle}
				subtitle={feeds.unpriced.length > 0 ? FEEDS.unpricedHint : undefined}
			>
				<Typography variant="body2">
					{feeds.unpriced.length === 0 ? FEEDS.unpricedNone : feeds.unpriced.join(", ")}
				</Typography>
			</SectionCard>
			<SectionCard
				title={FEEDS.actionsTitle}
				action={
					feeds.actionsToDecide > 0 ? (
						<Button variant="outlined" component={RouterLink} to={ROUTES.reviewActions}>
							{FEEDS.openDesk}
						</Button>
					) : undefined
				}
			>
				<Typography variant="body2">
					{feeds.actionsToDecide === 0
						? FEEDS.actionsNone
						: FEEDS.actionsSome(feeds.actionsToDecide)}
				</Typography>
			</SectionCard>
		</Box>
	</>
);

/**
 * Kosh's team's view of its data: every outside source and scheduled job
 * (failing first, with the last error), how far each kind of price has come
 * in, held shares with no price, and how many corporate actions wait. Only
 * Kosh's reviewers see it; the server refuses everyone else.
 */
export default function FeedsPage() {
	const access = useCanReview();
	const allowed = access.data?.canReview === true;
	const feeds = useFeeds(allowed);
	const refused =
		(!access.isPending && !access.isError && !allowed) || (feeds.isError && isRefused(feeds.error));

	let body: ReactNode;
	if (access.isPending || (allowed && feeds.isPending))
		body = (
			<Box aria-busy sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
				{[0, 1].map((row) => (
					<Skeleton key={row} variant="rounded" height={160} sx={{ borderRadius: 2.5 }} />
				))}
			</Box>
		);
	else if (refused)
		body = (
			<SectionCard>
				<EmptyState icon={<IconLock />} title={REVIEW.forbidden.title}>
					{REVIEW.forbidden.body}
				</EmptyState>
			</SectionCard>
		);
	else if (access.isError || feeds.isError || !feeds.data) {
		const failed = access.isError ? access : feeds;
		body = (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void failed.refetch()}>
						{FEEDS.retry}
					</Button>
				}
			>
				{errorWords(failed.error, FEEDS.loadFailed)}
			</Banner>
		);
	} else body = <FeedsBody feeds={feeds.data} />;

	return (
		<Page title={NAV.feeds} subtitle={allowed && !refused ? FEEDS.subtitle : undefined}>
			{body}
		</Page>
	);
}
