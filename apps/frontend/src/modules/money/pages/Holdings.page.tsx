import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { IconAlert, IconFilter, IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { Page } from "@frontend/components/layout/Page";
import { EMPTY } from "@frontend/copy/empty.copy";
import { HOLDINGS, KIND_LABEL } from "@frontend/copy/holdings.copy";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { NAV, ROUTES } from "@frontend/copy/nav.copy";
import { PERIODS_VIEW } from "@frontend/copy/periods.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { useDirectory } from "@frontend/modules/access/people.queries";
import { errorWords, firstNameOf } from "@frontend/modules/access/people.utils";
import { Caveats } from "@frontend/modules/money/components/Caveats";
import { Explain } from "@frontend/modules/money/components/Explain";
import { ScopePicker } from "@frontend/modules/money/components/ScopePicker";
import { HoldingsList } from "@frontend/modules/money/holdings/HoldingsList";
import { HoldingsTable } from "@frontend/modules/money/holdings/HoldingsTable";
import {
	type AssetClass,
	countStandings,
	defaultSort,
	filterHoldings,
	isNotFound,
	type ListFilter,
	largestGap,
	makeUp,
	type Sort,
	type StandingFilter,
	sortHoldings,
	visibleCount,
	windowWords,
} from "@frontend/modules/money/holdings/holdings.utils";
import { ListFooter } from "@frontend/modules/money/holdings/ListFooter";
import { HoldingsSkeleton, NothingMatches } from "@frontend/modules/money/holdings/ListStates";
import { MakeUpCard } from "@frontend/modules/money/holdings/MakeUpCard";
import { PeriodsView } from "@frontend/modules/money/holdings/PeriodsView";
import { SoldView } from "@frontend/modules/money/holdings/SoldView";
import { SortMenu } from "@frontend/modules/money/holdings/SortMenu";
import { nextSort } from "@frontend/modules/money/holdings/sort.utils";
import { useListView } from "@frontend/modules/money/holdings/useListView";
import { useHoldings, useSold } from "@frontend/modules/money/money.queries";
import { staleSx } from "@frontend/modules/money/overview/overview.utils";
import { EVERYTHING, useScope } from "@frontend/modules/money/scope";
import { GroupSwitch } from "@frontend/modules/money/sectors/GroupSwitch";
import { useBySector } from "@frontend/modules/money/sectors/use-by-sector";
import { useSectorSections } from "@frontend/modules/money/sectors/useSectorSections";
import { useSpan } from "@frontend/modules/money/view.queries";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useBaseline } from "../baseline.queries";

/**
 * Holdings: every script in the accounts being looked at, each judged on its
 * own buys and sells against the same money in the baseline on the same dates —
 * so it is plain which ones carried the selection and which held it back. The
 * Sold tab sets every sale against keeping the same shares instead.
 */
export default function HoldingsPage() {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	const { scope, setScope } = useScope();
	// The tab rides in the address beside the scope, and goes with every link to a
	// script — so "back" from one returns to this list as it was left.
	const { filter, change, search } = useListView();
	const showSold = filter === "sold";
	const showPeriods = filter === "periods";
	/** The held scripts' filter; the Sold and Periods tabs keep them as they were. */
	const standing: StandingFilter = filter === "sold" || filter === "periods" ? "all" : filter;

	/** Null until the person picks an order; then the default follows the filter. */
	const [chosenSort, setChosenSort] = useState<Sort | null>(null);
	const [expanded, setExpanded] = useState(false);
	const [kindChoice, setKindChoice] = useState<AssetClass | "all">("all");
	const [sortAnchor, setSortAnchor] = useState<HTMLElement | null>(null);
	const [scopeGone, setScopeGone] = useState(false);
	const baseline = useBaseline();
	const [bySector, setBySector] = useBySector();
	const span = useSpan();

	const holdings = useHoldings(scope, span);
	const sold = useSold(scope, span);
	const directory = useDirectory();

	// A group or account that is not there any more (deleted, no longer shared):
	// say so once and show everything instead, rather than an error to puzzle over.
	const gone = scope.kind !== "everything" && isNotFound(holdings.error);
	useEffect(() => {
		if (!gone) return;
		setScopeGone(true);
		setScope(EVERYTHING);
	}, [gone, setScope]);
	const pickScope = (next: Scope) => {
		setScopeGone(false);
		setScope(next);
	};

	/** On a phone a script held in one account is tagged with whose it is, as on the board. */
	const firstNames = useMemo(() => {
		const holders = new Map((directory.data?.holders ?? []).map((h) => [h.id, firstNameOf(h.displayName)]));
		return new Map((directory.data?.accounts ?? []).map((a) => [a.id, holders.get(a.personId)]));
	}, [directory.data]);

	const data = holdings.data;
	const all = data?.holdings ?? [];
	const counts = countStandings(all);
	const parts = data ? makeUp(data.byClass) : [];
	// The kind chips are the phone board's; a kind nothing is held in any more filters nothing.
	const kind = phone && parts.some((part) => part.assetClass === kindChoice) ? kindChoice : "all";
	const sort = chosenSort ?? defaultSort(standing);
	const filtered = sortHoldings(filterHoldings(all, standing, kind), sort);
	// By sector, every row shows: a sector cut short would mislead.
	const rows = bySector ? filtered : filtered.slice(0, visibleCount(filtered.length, expanded));
	const grouped = useSectorSections(rows, scope, span, bySector && !showSold && !showPeriods);
	const soldScripts = sold.data?.scripts;
	/** Sold outright: no longer among the held scripts. */
	const soldOut = soldScripts?.filter((script) => !script.stillHeld).length ?? 0;
	const listed = Boolean(data) && !data?.flags.empty && (all.length > 0 || showSold);

	const tabs = [
		{ value: "all", word: HOLDINGS.tabs.all, count: counts.all, label: HOLDINGS.all(counts.all) },
		{
			value: "ahead",
			word: HOLDINGS.tabs.ahead,
			count: counts.ahead,
			label: HOLDINGS.ahead(counts.ahead),
			icon: <IconTrend />,
		},
		{
			value: "behind",
			word: HOLDINGS.tabs.behind,
			count: counts.behind,
			label: HOLDINGS.behind(counts.behind),
			icon: <IconAlert />,
		},
		{ value: "sold", word: SOLD.tabWord, count: soldScripts?.length, label: SOLD.tab(soldScripts?.length) },
		{ value: "periods", word: PERIODS_VIEW.tab, count: undefined, label: PERIODS_VIEW.tab },
	] as const;
	const setFilter = (next: ListFilter) => change({ filter: next });

	const footer = (
		<ListFooter
			shown={rows.length}
			total={filtered.length}
			order={HOLDINGS.sortedBy[sort.key]}
			onShowAll={() => setExpanded(true)}
		/>
	);

	const count = data && listed ? HOLDINGS.count(all.length, data.scope.accounts, soldOut) : null;
	// The header says the period; this says where each script's comparison starts.
	const judged = HOLDINGS.judged(baseline.short, data ? windowWords(data.window, span.range) !== null : false);
	const yearly = data?.window.yearly ?? true;

	return (
		<Page
			title={NAV.holdings}
			subtitle={count ? (phone ? count : `${count} ${judged}`) : HOLDINGS.fallbackSubtitle}
			actions={<ScopePicker value={scope} onChange={pickScope} />}
			barAction={
				phone && listed && !showSold && !showPeriods ? (
					<IconButton
						aria-label={`${HOLDINGS.sortLabel}: ${HOLDINGS.sortChoice[sort.key]}`}
						aria-haspopup="menu"
						onClick={(event) => setSortAnchor(event.currentTarget)}
					>
						<IconFilter />
					</IconButton>
				) : undefined
			}
		>
			{scopeGone && <Banner>{MONEY.scopeGone}</Banner>}

			{holdings.isPending || gone ? (
				<HoldingsSkeleton />
			) : holdings.isError || !data ? (
				<Banner
					tone="bad"
					action={
						<Button variant="outlined" onClick={() => void holdings.refetch()}>
							{MONEY.retry}
						</Button>
					}
				>
					{errorWords(holdings.error, MONEY.loadFailed)}
				</Banner>
			) : data.flags.empty ? (
				<SectionCard>
					{scope.kind === "everything" ? (
						<EmptyState
							icon={<IconTrend />}
							title={EMPTY.holdings.title}
							actions={
								<Button component={Link} to={ROUTES.accounts} variant="contained">
									{EMPTY.holdings.action}
								</Button>
							}
						>
							{EMPTY.holdings.body}
						</EmptyState>
					) : (
						<EmptyState
							icon={<IconTrend />}
							title={HOLDINGS.emptyScoped.title}
							actions={
								<>
									<Button component={Link} to={ROUTES.accounts} variant="contained">
										{EMPTY.holdings.action}
									</Button>
									<Button variant="outlined" onClick={() => pickScope(EVERYTHING)}>
										{HOLDINGS.emptyScoped.showEverything}
									</Button>
								</>
							}
						>
							{HOLDINGS.emptyScoped.body}
						</EmptyState>
					)}
				</SectionCard>
			) : all.length === 0 && !showSold ? (
				<>
					<Caveats flags={data.flags} />
					<SectionCard>
						{/* No sales in a shorter window says nothing about whether anything was ever bought. */}
						{soldScripts?.length === 0 && data.window.whole ? (
							<EmptyState icon={<IconTrend />} title={HOLDINGS.noTrades.title}>
								{HOLDINGS.noTrades.body}
							</EmptyState>
						) : (
							<EmptyState
								icon={<IconTrend />}
								title={HOLDINGS.nothingHeldNow.title}
								actions={
									<Button variant="contained" onClick={() => setFilter("sold")}>
										{SOLD.seeSold}
									</Button>
								}
							>
								{HOLDINGS.nothingHeldNow.body}
							</EmptyState>
						)}
					</SectionCard>
				</>
			) : (
				<Box
					aria-busy={holdings.isPlaceholderData}
					sx={{
						display: "flex",
						flexDirection: "column",
						gap: 2,
						// The figures of the last selection stay put, dimmed, while the next one loads.
						opacity: holdings.isPlaceholderData ? 0.55 : 1,
						transition: theme.transitions.create("opacity", { duration: 200 }),
					}}
				>
					<Caveats flags={data.flags} />
					<MakeUpCard parts={parts} />

					{phone ? (
						<>
							<Segmented<ListFilter>
								ariaLabel={HOLDINGS.filterLabel(baseline.short)}
								value={filter}
								onChange={setFilter}
								fullWidth
								// Five tabs share a phone's width: the count goes under each word.
								options={tabs.map(({ value, word, count }) => ({
									value,
									label: <TabLabel word={word} count={count} />,
								}))}
							/>
							{parts.length > 1 && !showSold && !showPeriods && (
								<FilterChips<AssetClass | "all">
									ariaLabel={HOLDINGS.kindFilterLabel}
									value={kind}
									onChange={setKindChoice}
									options={[
										{ value: "all", label: HOLDINGS.allKinds },
										...parts.map((part) => ({ value: part.assetClass, label: KIND_LABEL[part.assetClass] })),
									]}
								/>
							)}
						</>
					) : (
						<FilterChips<ListFilter>
							ariaLabel={HOLDINGS.filterLabel(baseline.short)}
							value={filter}
							onChange={setFilter}
							options={tabs}
						/>
					)}

					{!showSold && <GroupSwitch value={bySector} onChange={setBySector} phone={phone} />}

					{showSold ? (
						<SoldView scope={scope} span={span} search={search} />
					) : showPeriods ? (
						<PeriodsView scope={scope} search={search} phone={phone} bySector={bySector} />
					) : filtered.length === 0 ? (
						<SectionCard>
							<NothingMatches
								filter={standing}
								kind={kind}
								anyCompared={counts.ahead + counts.behind > 0}
								onShowAll={() => {
									setFilter("all");
									setKindChoice("all");
								}}
							/>
						</SectionCard>
					) : (
						<SectionCard padding="none" sx={[{ overflow: "hidden" }, staleSx(grouped.isPlaceholderData)]}>
							{grouped.caption && (
								<Typography variant="caption" component="p" sx={{ px: 2.5, py: 1.25, m: 0 }}>
									{grouped.caption}
									<Explain {...INFO.sectorIndex} />
								</Typography>
							)}
							{phone ? (
								<HoldingsList
									rows={rows}
									shortNameOf={(account) => firstNames.get(account.accountId) ?? account.label}
									search={search}
									footer={footer}
									sections={grouped.sections}
									noteOf={grouped.noteOf}
								/>
							) : (
								<HoldingsTable
									rows={rows}
									largestGap={largestGap(all)}
									sort={sort}
									onSort={(key) => setChosenSort(nextSort(sort, key))}
									search={search}
									footer={footer}
									sections={grouped.sections}
									noteOf={grouped.noteOf}
									yearly={yearly}
								/>
							)}
						</SectionCard>
					)}

					<Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
						{/* On a wide screen the column headings carry these ⓘ; a phone's list has no headings. */}
						{phone && !showSold && !showPeriods && (
							<Typography variant="caption" sx={{ color: "text.secondary" }}>
								{judged}
								<Explain {...INFO.effect(baseline.words)} />
							</Typography>
						)}
						{!yearly && !showSold && !showPeriods && (
							<Typography variant="caption" sx={{ color: "text.secondary" }}>
								{HOLDINGS.shortWindow}
								<Explain {...INFO.windowChange} />
							</Typography>
						)}
						<Caveats flags={{}} pricesAsOf={data.pricesAsOf} />
					</Box>
				</Box>
			)}

			<SortMenu
				anchor={sortAnchor}
				current={sort.key}
				onClose={() => setSortAnchor(null)}
				onPick={(key) => {
					// "Effect" goes back to following the filter: furthest behind first under Behind.
					setChosenSort(key === "effect" ? null : { key, dir: "desc" });
					setSortAnchor(null);
				}}
			/>
		</Page>
	);
}

/** A phone tab: its word, and under it how many (nothing while that loads). */
const TabLabel = ({ word, count }: { word: string; count: number | undefined }) => (
	<Box component="span" sx={{ display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.2 }}>
		<span>{word}</span>
		<Box component="span" sx={{ fontSize: "0.75rem", fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
			{count === undefined ? "\u00a0" : ` ${count}`}
		</Box>
	</Box>
);
