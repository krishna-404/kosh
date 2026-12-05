import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { IconAdd, IconCheck, IconLock, IconSearch } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { ReviewItem } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { Page } from "@frontend/components/layout/Page";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { NAV } from "@frontend/copy/nav.copy";
import { useDebounced } from "@frontend/hooks/useDebounced";
import { errorWords } from "@frontend/modules/access/people.utils";
import { type ReactNode, useState } from "react";
import { NoteDialog } from "../components/NoteDialog";
import { ReviewItemCard } from "../components/ReviewItemCard";
import { TermsDialog } from "../components/TermsDialog";
import { useCanReview, useReviewList } from "../review.queries";
import { isRefused, REVIEW_FILTERS, type ReviewFilter, searchable } from "../review.utils";
import { useReviewDecisions } from "../useReviewDecisions";

/** How long the typing must pause before the list is searched: each search counts against the desk's limit. */
const SEARCH_PAUSE_MS = 400;

const Loading = () => (
	<Box aria-busy sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
		{[0, 1].map((row) => (
			<Skeleton key={row} variant="rounded" height={220} sx={{ borderRadius: 2.5 }} />
		))}
	</Box>
);

/**
 * The review desk: splits, bonuses, mergers and demergers, decided once by
 * Kosh's team for every account that held the share. Lists the actions in
 * one state (waiting, by default), searched by symbol, name or ISIN; each can
 * be applied with its terms, rejected or kept for the record, and an action
 * no feed carries can be entered. Only Kosh's reviewers see it — the server
 * refuses everyone else, and so does this page.
 */
export default function CorporateActionsReviewPage() {
	const access = useCanReview();
	const allowed = access.data?.canReview === true;

	const [filter, setFilter] = useState<ReviewFilter>("review");
	const [text, setText] = useState("");
	const search = searchable(useDebounced(text, SEARCH_PAUSE_MS));
	const list = useReviewList(filter, search, allowed);
	const decisions = useReviewDecisions();

	// The item stays while its dialog closes, so the dialog does not empty under the reader.
	const [termsItem, setTermsItem] = useState<ReviewItem | null>(null);
	const [termsOpen, setTermsOpen] = useState(false);
	const [noteFor, setNoteFor] = useState<{ item: ReviewItem; verdict: "rejected" | "info" } | null>(
		null,
	);
	const [noteOpen, setNoteOpen] = useState(false);

	const openTerms = (item: ReviewItem | null) => {
		setTermsItem(item);
		setTermsOpen(true);
	};
	const openNote = (item: ReviewItem, verdict: "rejected" | "info") => {
		setNoteFor({ item, verdict });
		setNoteOpen(true);
	};

	const refused =
		(!access.isPending && !access.isError && !allowed) || (list.isError && isRefused(list.error));

	let body: ReactNode;
	if (access.isPending) body = <Loading />;
	else if (access.isError)
		body = (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void access.refetch()}>
						{REVIEW.retry}
					</Button>
				}
			>
				{errorWords(access.error, REVIEW.loadFailed)}
			</Banner>
		);
	else if (refused)
		body = (
			<SectionCard>
				<EmptyState icon={<IconLock />} title={REVIEW.forbidden.title}>
					{REVIEW.forbidden.body}
				</EmptyState>
			</SectionCard>
		);
	else if (list.isPending) body = <Loading />;
	else if (list.isError)
		body = (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void list.refetch()}>
						{REVIEW.retry}
					</Button>
				}
			>
				{errorWords(list.error, REVIEW.loadFailed)}
			</Banner>
		);
	else if (list.data.length === 0) {
		const waiting = filter === "review" && search === undefined;
		const words = waiting ? REVIEW.empty.waiting : REVIEW.empty.other;
		body = (
			<SectionCard>
				<EmptyState icon={waiting ? <IconCheck /> : <IconSearch />} title={words.title}>
					{words.body}
				</EmptyState>
			</SectionCard>
		);
	} else
		body = (
			<Box
				component="ul"
				aria-busy={list.isPlaceholderData}
				sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}
			>
				{list.data.map((item) => (
					<Box component="li" key={item.actionId}>
						<ReviewItemCard
							item={item}
							onApplies={() => openTerms(item)}
							onReject={() => openNote(item, "rejected")}
							onRecordOnly={() => openNote(item, "info")}
						/>
					</Box>
				))}
			</Box>
		);

	const desk = allowed && !refused;

	return (
		<Page
			title={NAV.reviewActions}
			subtitle={desk ? REVIEW.subtitle : undefined}
			actions={
				desk ? (
					<Button variant="contained" startIcon={<IconAdd />} onClick={() => openTerms(null)}>
						{REVIEW.newAction}
					</Button>
				) : undefined
			}
		>
			{desk && (
				<Box
					sx={{
						display: "flex",
						flexDirection: { xs: "column", md: "row" },
						alignItems: { md: "center" },
						gap: 1.25,
					}}
				>
					<TextField
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={REVIEW.search}
						type="search"
						slotProps={{
							htmlInput: { "aria-label": REVIEW.search, maxLength: 60 },
							input: {
								startAdornment: (
									<Box
										aria-hidden
										sx={(theme) => ({
											display: "flex",
											mr: 1,
											color: theme.vars.palette.kosh.ink3,
											"& svg": { fontSize: 20 },
										})}
									>
										<IconSearch />
									</Box>
								),
							},
						}}
						sx={{ width: { xs: "100%", md: 280 }, flex: "none" }}
					/>
					<FilterChips<ReviewFilter>
						ariaLabel={REVIEW.filterLabel}
						value={filter}
						onChange={setFilter}
						options={REVIEW_FILTERS.map((value) => ({ value, label: REVIEW.filters[value] }))}
						sx={{ mx: { xs: -2, md: 0 }, px: { xs: 2, md: 0 } }}
					/>
				</Box>
			)}

			{body}

			{desk && (
				<>
					<TermsDialog
						open={termsOpen}
						onClose={() => setTermsOpen(false)}
						item={termsItem}
						decisions={decisions}
					/>
					<NoteDialog
						open={noteOpen}
						onClose={() => setNoteOpen(false)}
						item={noteFor?.item ?? null}
						verdict={noteFor?.verdict ?? "rejected"}
						decisions={decisions}
					/>
				</>
			)}
		</Page>
	);
}
