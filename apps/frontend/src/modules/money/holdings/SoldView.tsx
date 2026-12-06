import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { MONEY } from "@frontend/copy/money.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useState } from "react";
import { useSold } from "../money.queries";
import { visibleCount } from "./holdings.utils";
import { ListFooter } from "./ListFooter";
import { SoldList } from "./SoldList";
import { SoldSummary } from "./SoldSummary";
import { largestResult } from "./sold.utils";

interface SoldViewProps {
	scope: Scope;
	phone: boolean;
	/** The scope and tab, as a query string, carried to each script's page. */
	search: string;
}

/**
 * Holdings' Sold tab: what every sale came to against keeping the same
 * shares — the net first, then each script.
 */
export const SoldView = ({ scope, phone, search }: SoldViewProps) => {
	const sold = useSold(scope);
	const [expanded, setExpanded] = useState(false);

	if (sold.isPending)
		return (
			<>
				<Skeleton variant="rounded" sx={{ height: { xs: 280, md: 248 }, borderRadius: 2.5 }} />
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

	const { total, scripts } = sold.data;
	if (scripts.length === 0)
		return (
			<SectionCard>
				<EmptyState icon={<IconTrend />} title={SOLD.none.title}>
					{SOLD.none.body}
				</EmptyState>
			</SectionCard>
		);

	const rows = scripts.slice(0, visibleCount(scripts.length, expanded));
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
			<SoldSummary total={total} />
			<SectionCard padding="none" sx={{ overflow: "hidden" }}>
				<SoldList
					rows={rows}
					largest={largestResult(scripts)}
					phone={phone}
					search={search}
					footer={
						<ListFooter
							shown={rows.length}
							total={scripts.length}
							order={SOLD.sortedBy}
							onShowAll={() => setExpanded(true)}
						/>
					}
				/>
			</SectionCard>
		</Box>
	);
};
