import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { MONEY } from "@frontend/copy/money.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useState } from "react";
import { useBaseline } from "../baseline.queries";
import { useSold } from "../money.queries";
import type { Span } from "../span";
import { visibleCount, windowWords } from "./holdings.utils";
import { ListFooter } from "./ListFooter";
import { SoldExitsCard } from "./SoldExitsCard";
import { SoldHeldCard } from "./SoldHeldCard";
import { SoldKeptCard } from "./SoldKeptCard";
import { SoldList } from "./SoldList";
import { DEFAULT_SOLD_SORTS, exitOf, type SoldSorts, sortSold } from "./sold.utils";
import { nextSorts } from "./sort.utils";

type ExitFilter = "all" | "profit" | "loss";

/** The three cards: side by side where there is room, one under the other below it. */
const cards = {
	display: "grid",
	gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(3, minmax(0, 1fr))" },
	gap: 2,
} as const;

interface SoldViewProps {
	scope: Scope;
	/** The header's period or days picked: only the sales made in it are listed. */
	span: Span;
	/** The scope and tab, as a query string, carried to each script's page. */
	search: string;
}

/**
 * Holdings' Sold tab: every sale in the header's days, asked three things —
 * did it make money, did buying and selling it beat the same money in the
 * baseline, and was selling right (kept to today, would the shares have
 * beaten the portfolio). The totals first, side by side where there is
 * room, then each script, all or only those sold at a profit or at a loss.
 */
export const SoldView = ({ scope, span, search }: SoldViewProps) => {
	const sold = useSold(scope, span);
	const [expanded, setExpanded] = useState(false);
	const [filter, setFilter] = useState<ExitFilter>("all");
	const [sorts, setSorts] = useState<SoldSorts>(DEFAULT_SOLD_SORTS);
	const b = useBaseline().short;

	if (sold.isPending)
		return (
			<>
				<Box sx={cards}>
					<Skeleton variant="rounded" sx={{ height: 280, borderRadius: 2.5 }} />
					<Skeleton variant="rounded" sx={{ height: 280, borderRadius: 2.5 }} />
					<Skeleton variant="rounded" sx={{ height: 280, borderRadius: 2.5 }} />
				</Box>
				<Skeleton variant="rounded" sx={{ height: { xs: 360, md: 420 }, borderRadius: 2.5 }} />
			</>
		);
	if (sold.isError)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void sold.refetch()}>
						{MONEY.retry}
					</Button>
				}
			>
				{errorWords(sold.error, MONEY.loadFailed)}
			</Banner>
		);

	const { total, scripts, window } = sold.data;
	// Only the sales in the header's days are listed: say which days.
	const when = windowWords(window, span.range);
	if (scripts.length === 0) {
		const none = when === null ? SOLD.none : SOLD.noneIn(when);
		return (
			<SectionCard>
				<EmptyState icon={<IconTrend />} title={none.title}>
					{none.body}
				</EmptyState>
			</SectionCard>
		);
	}

	const { exits } = total;
	const listed = sortSold(
		filter === "all" ? scripts : scripts.filter((script) => exitOf(script) === filter),
		sorts,
	);

	const rows = listed.slice(0, visibleCount(listed.length, expanded));
	return (
		<Box
			aria-busy={sold.isPlaceholderData}
			sx={(theme) => ({
				display: "flex",
				flexDirection: "column",
				gap: 2,
				// The last selection's figures stay put, dimmed, while the next one loads.
				opacity: sold.isPlaceholderData ? 0.55 : 1,
				transition: theme.transitions.create("opacity", { duration: 200 }),
			})}
		>
			{when !== null && (
				<Typography variant="subtitle2" component="h2" sx={{ m: 0 }}>
					{SOLD.listed(when)}
				</Typography>
			)}
			<Box sx={cards}>
				<SoldExitsCard exits={exits} />
				<SoldHeldCard held={total.held} />
				<SoldKeptCard kept={total.ifKept} />
			</Box>
			<FilterChips<ExitFilter>
				ariaLabel={SOLD.exits.filterLabel}
				value={filter}
				onChange={(next) => {
					setFilter(next === filter ? "all" : next);
					setExpanded(false);
				}}
				options={[
					{ value: "all", label: SOLD.exits.filter.all(scripts.length) },
					{ value: "profit", label: SOLD.exits.filter.profit(exits.profit.count) },
					{ value: "loss", label: SOLD.exits.filter.loss(exits.loss.count) },
				]}
			/>
			<SectionCard padding="none" sx={{ overflow: "hidden" }}>
				<SoldList
					rows={rows}
					sorts={sorts}
					onSort={(key, add) => setSorts(nextSorts(sorts, key, add))}
					search={search}
					footer={
						<ListFooter
							shown={rows.length}
							total={listed.length}
							order={SOLD.order(sorts.map((sort) => SOLD.sortedBy(sort.key, sort.dir, b)))}
							onShowAll={() => setExpanded(true)}
						/>
					}
				/>
			</SectionCard>
		</Box>
	);
};
