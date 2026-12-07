import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate, formatWhen } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconLock } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SectorList } from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { Page } from "@frontend/components/layout/Page";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { NAV } from "@frontend/copy/nav.copy";
import { SECTOR_DESK } from "@frontend/copy/sector_desk.copy";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { type ReactNode, useState } from "react";
import { IndexDialog } from "../components/IndexDialog";
import { ShareSectors } from "../components/ShareSectors";
import { useCanReview } from "../review.queries";
import { isRefused } from "../review.utils";
import { useSectorList } from "../sectors.queries";

const WORDS = SECTOR_DESK;

type Row = SectorList["sectors"][number];

const sourceWords = (row: Row): string =>
	row.source === "chosen"
		? WORDS.source.chosen(row.setBy, row.setAt === null ? null : formatWhen(row.setAt))
		: WORDS.source[row.source];

const SectorRow = ({ row, onChange }: { row: Row; onChange: () => void }) => (
	<Box component="li" sx={{ px: 2.5, py: 1.25, display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
		<Box sx={{ flex: 1, minWidth: 220 }}>
			<Typography variant="subtitle2" component="div">
				{row.sector}
			</Typography>
			<Typography variant="body2" component="div">
				{row.index ? SECTORS.indexName(row.index) : WORDS.noIndex}
			</Typography>
			<Typography variant="caption" component="div">
				{[
					WORDS.shares(row.shares),
					sourceWords(row),
					row.index ? WORDS.pricedThrough(row.index.pricedThrough && formatDate(row.index.pricedThrough)) : null,
				]
					.filter(Boolean)
					.join(" · ")}
			</Typography>
		</Box>
		<Button variant="outlined" onClick={onChange}>
			{WORDS.changeIndex}
		</Button>
	</Box>
);

const DeskBody = ({ list }: { list: SectorList }) => {
	const [changing, setChanging] = useState<string | null>(null);
	return (
		<>
			<SectionCard title={WORDS.listTitle} subtitle={WORDS.listHint} padding="none">
				{list.sectors.length === 0 ? (
					<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
						{WORDS.listEmpty}
					</Typography>
				) : (
					<Box
						component="ul"
						sx={(theme) => ({
							m: 0,
							p: 0,
							listStyle: "none",
							borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
							"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
						})}
					>
						{list.sectors.map((row) => (
							<SectorRow key={row.sector} row={row} onChange={() => setChanging(row.sector)} />
						))}
					</Box>
				)}
			</SectionCard>
			<ShareSectors sectors={list.sectors.map((s) => s.sector)} />
			<IndexDialog sector={changing} onClose={() => setChanging(null)} />
		</>
	);
};

/**
 * Kosh's team's desk for sectors: what each sector is compared with (Kosh's
 * default fund, one chosen here, or nothing), and a share's sector set by
 * hand over the broker's. Only Kosh's reviewers see it; the server refuses
 * everyone else.
 */
export default function SectorsDeskPage() {
	const access = useCanReview();
	const allowed = access.data?.canReview === true;
	const list = useSectorList(allowed);
	const refused = (!access.isPending && !access.isError && !allowed) || (list.isError && isRefused(list.error));

	let body: ReactNode;
	if (access.isPending || (allowed && list.isPending))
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
	else if (access.isError || list.isError || !list.data) {
		const failed = access.isError ? access : list;
		body = (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void failed.refetch()}>
						{WORDS.retry}
					</Button>
				}
			>
				{errorWords(failed.error, WORDS.loadFailed)}
			</Banner>
		);
	} else body = <DeskBody list={list.data} />;

	return (
		<Page title={NAV.sectorDesk} subtitle={allowed && !refused ? WORDS.subtitle : undefined}>
			{body}
		</Page>
	);
}
