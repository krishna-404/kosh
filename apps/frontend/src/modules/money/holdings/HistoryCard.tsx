import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { RowItem, RowList } from "@connected-repo/ui-mui/kosh/RowItem";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { SCRIPT } from "@frontend/copy/holdings.copy";
import { INFO } from "@frontend/copy/info.copy";
import { useState } from "react";
import { Explain } from "../components/Explain";
import { type HistoryFilter, historyFilters, historyLine, historyNote, inFilter } from "./history.utils";
import { visibleCount } from "./holdings.utils";

/** How many lines show before "Show all". */
const FIRST_EVENTS = 12;

interface HistoryCardProps {
	/** Newest first, as the API gives them. */
	history: ShareEvent[];
}

/**
 * Everything that happened to the script in the accounts in view, newest
 * first — buys and sells, splits, bonuses and mergers, dividends, shares a
 * broker put in — the lines its figures are built from.
 */
export const HistoryCard = ({ history }: HistoryCardProps) => {
	const [filter, setFilter] = useState<HistoryFilter>("all");
	const [expanded, setExpanded] = useState(false);
	const filters = historyFilters(history);
	const chosen = filters.includes(filter) ? filter : "all";
	const lines = history.filter((event) => inFilter(event, chosen));
	const shown = lines.slice(0, visibleCount(lines.length, expanded, FIRST_EVENTS));

	return (
		<SectionCard title={SCRIPT.historyTitle} subtitle={SCRIPT.historySubtitle} padding="none" sx={{ overflow: "hidden" }}>
			{filters.length > 1 && (
				<FilterChips<HistoryFilter>
					ariaLabel={SCRIPT.historyFilterLabel}
					value={chosen}
					onChange={(value) => {
						setFilter(value);
						setExpanded(false);
					}}
					options={filters.map((value) => ({ value, label: SCRIPT.historyFilters[value] }))}
					sx={{ px: { xs: 2, md: 2.5 }, pb: 1.5 }}
				/>
			)}
			{history.length === 0 ? (
				<Typography variant="body2" sx={{ px: 2.5, pb: 2.5, color: "text.secondary" }}>
					{SCRIPT.noHistory}
				</Typography>
			) : (
				<RowList sx={(theme) => ({ borderTop: `1px solid ${theme.vars.palette.kosh.line}` })}>
					{shown.map((event, index) => {
						const note = historyNote(event);
						return (
							<RowItem
								// A day can hold two identical lines; the position tells them apart.
								key={`${event.kind}-${event.date}-${event.accountId}-${index}`}
								primary={historyLine(event)}
								secondary={[formatDate(event.date), event.accountLabel, note].filter(Boolean).join(" · ")}
								trailing={<HistoryTrailing event={event} />}
								sx={{ px: { xs: 2, md: 2.5 } }}
							/>
						);
					})}
				</RowList>
			)}
			{shown.length < lines.length && (
				<Box
					sx={(theme) => ({
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						gap: 1.5,
						px: { xs: 2, md: 2.5 },
						py: 1,
						borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
					})}
				>
					<Typography variant="body2" sx={{ flex: "1 1 180px", color: "text.secondary" }}>
						{SCRIPT.showingHistory(shown.length, lines.length)}
					</Typography>
					<Button variant="text" onClick={() => setExpanded(true)}>
						{SCRIPT.showAll(lines.length)}
					</Button>
				</Box>
			)}
		</SectionCard>
	);
};

/** The amount for money that moved; a tag for what is not counted yet. */
const HistoryTrailing = ({ event }: { event: ShareEvent }) => {
	if (event.kind === "trade") return <Money value={event.value} sx={{ fontSize: "0.8125rem", fontWeight: 700 }} />;
	if (event.kind === "dividend") return <Money value={event.amount} sx={{ fontSize: "0.8125rem", fontWeight: 700 }} />;
	if (event.kind === "action" && event.state === "review")
		return (
			<Box component="span" sx={{ display: "inline-flex", alignItems: "center" }}>
				<Tag tone="pending">{SCRIPT.beingCheckedTag}</Tag>
				<Explain {...INFO.beingChecked} />
			</Box>
		);
	return null;
};
