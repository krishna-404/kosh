import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconAlert } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { PERIODS_VIEW } from "@frontend/copy/periods.copy";
import { SECTORS } from "@frontend/copy/sectors.copy";
import { VIEW } from "@frontend/copy/view.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useMemo } from "react";
import { useBaseline } from "../baseline.queries";
import { Explain } from "../components/Explain";
import { Gap } from "../components/Gap";
import { useMoves } from "../money.queries";
import { staleSx } from "../overview/overview.utils";
import { type PeriodGroup, periodGroups } from "../sectors/sector_groups.utils";
import { useSpan } from "../view.queries";
import { type Column, countTurning, type PeriodRow, periodRows } from "./periods.utils";
import { linkedRow, RowLink } from "./RowLink";

const WORDS = PERIODS_VIEW;

/** The name column, then one per period; on a phone the periods scroll under a fixed name. */
const grid = (columns: number, phone: boolean) => ({
	display: "grid",
	gridTemplateColumns: `minmax(${phone ? 128 : 180}px, 1fr) repeat(${columns}, ${phone ? 68 : 84}px)`,
	columnGap: phone ? 1 : 1.5,
	alignItems: "center",
	px: phone ? 2 : 2.5,
});

/** The name stays in view while the periods scroll beside it. */
const pinned = (phone: boolean) =>
	phone
		? ({ position: "sticky", left: 0, zIndex: 1, bgcolor: "inherit", alignSelf: "stretch", display: "flex", alignItems: "center" } as const)
		: {};

interface PeriodsViewProps {
	scope: Scope;
	/** The scope and tab, as a query string, carried to each script's page. */
	search: string;
	phone: boolean;
	/** The scripts under their sectors, each sector with its own gaps. */
	bySector: boolean;
}

/**
 * Holdings' Periods tab: one row per script held, one column per period (the
 * latest day to five years), each the script's own price move against the
 * main baseline's over the same days. The ones turning weaker — ahead over
 * the long run, behind lately — come first and say so (`periods.utils.ts`).
 */
export const PeriodsView = ({ scope, search, phone, bySector }: PeriodsViewProps) => {
	const baseline = useBaseline();
	const span = useSpan();
	const moves = useMoves(scope, span.range);
	const laid = useMemo(() => {
		if (!moves.data) return null;
		const { columns, rows } = periodRows(moves.data);
		const groups: readonly PeriodGroup[] = bySector
			? periodGroups(moves.data, columns, rows)
			: [{ sector: null, gaps: {}, trend: "unknown", rows }];
		return { columns, rows, groups };
	}, [moves.data, bySector]);

	if (moves.isPending) return <Skeleton variant="rounded" height={420} sx={{ borderRadius: 2.5 }} />;
	if (moves.isError || !moves.data || !laid)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void moves.refetch()}>
						{MONEY.retry}
					</Button>
				}
			>
				{errorWords(moves.error, WORDS.loadFailed)}
			</Banner>
		);

	const { columns, rows, groups } = laid;
	const to = moves.data.periods[0]?.to;
	const turning = countTurning(rows);
	return (
		<Box aria-busy={moves.isPlaceholderData} sx={staleSx(moves.isPlaceholderData)}>
			<SectionCard
				padding="none"
				title={
					<>
						{WORDS.title}
						<Explain {...INFO.turningWeaker(baseline.words)} />
					</>
				}
				subtitle={to ? WORDS.subtitle(baseline.name, formatDate(to)) : undefined}
			>
				{columns.length === 0 || !to ? (
					<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
						{WORDS.noMarket(baseline.name)}
					</Typography>
				) : rows.length === 0 ? (
					<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
						{WORDS.noScripts}
					</Typography>
				) : (
					<>
						<Typography variant="body2" component="p" sx={{ px: 2.5, pb: 1.5, m: 0 }}>
							{WORDS.turningCount(turning, rows.length, baseline.name)}
						</Typography>
						{phone && (
							<Typography variant="caption" component="p" sx={{ px: 2, pb: 1, m: 0 }}>
								{WORDS.scrollHint}
							</Typography>
						)}
						<Table
							columns={columns}
							groups={groups}
							headed={bySector}
							search={search}
							phone={phone}
							label={WORDS.tableLabel(baseline.name)}
						/>
					</>
				)}
			</SectionCard>
		</Box>
	);
};

interface TableProps {
	columns: readonly Column[];
	groups: readonly PeriodGroup[];
	/** Each group under a heading row of its own (by sector). */
	headed: boolean;
	search: string;
	phone: boolean;
	label: string;
}

const Table = ({ columns, groups, headed, search, phone, label }: TableProps) => (
	<Box sx={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
		<Box role="table" aria-label={label} sx={{ minWidth: "max-content", width: "100%" }}>
			<Box role="rowgroup">
				<Box
					role="row"
					sx={[
						grid(columns.length, phone),
						(theme) => ({
							minHeight: 40,
							bgcolor: theme.vars.palette.kosh.surface2,
							color: theme.vars.palette.kosh.ink2,
							fontSize: "0.75rem",
							fontWeight: 700,
							letterSpacing: "0.05em",
							textTransform: "uppercase",
						}),
					]}
				>
					<Box role="columnheader" sx={pinned(phone)}>
						{WORDS.script}
					</Box>
					{columns.map((c) => (
						<Box
							key={c.period}
							role="columnheader"
							aria-label={WORDS.columnFrom(MONEY.period[c.period], formatDate(c.from))}
							title={WORDS.columnFrom(MONEY.period[c.period], formatDate(c.from))}
							sx={{ textAlign: "right" }}
						>
							{VIEW.chip[c.period]}
						</Box>
					))}
				</Box>
			</Box>
			{groups.map((group) => (
				<Box role="rowgroup" key={group.sector ?? ""}>
					{headed && <GroupRow group={group} columns={columns} phone={phone} />}
					{group.rows.map((row) => (
						<Row key={row.instrumentId} row={row} columns={columns} search={search} phone={phone} />
					))}
				</Box>
			))}
		</Box>
	</Box>
);

/** A sector's heading row: its name, and its own gap over each period (none for the shares in no sector). */
const GroupRow = ({ group, columns, phone }: { group: PeriodGroup; columns: readonly Column[]; phone: boolean }) => (
	<Box
		role="row"
		sx={[
			grid(columns.length, phone),
			(theme) => ({
				minHeight: 48,
				py: 0.75,
				bgcolor: theme.vars.palette.kosh.surface2,
				borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
			}),
		]}
	>
		<Box role="rowheader" sx={[{ minWidth: 0 }, pinned(phone)]}>
			<Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 0.25 }}>
				<Typography variant="subtitle2" component="span">
					{group.sector ?? SECTORS.notKnown}
				</Typography>
				{group.trend === "turning" && (
					<Tag tone="bad" icon={<IconAlert />}>
						{WORDS.trend.turning}
					</Tag>
				)}
			</Box>
		</Box>
		{columns.map((c) => {
			const gap = group.sector === null ? null : (group.gaps[c.period] ?? null);
			return (
				<Box key={c.period} role="cell" sx={{ textAlign: "right", fontSize: "0.8125rem", fontWeight: 700 }}>
					{gap !== null && <Gap value={gap} stacked />}
				</Box>
			);
		})}
	</Box>
);

const Row = ({ row, columns, search, phone }: { row: PeriodRow; columns: readonly Column[]; search: string; phone: boolean }) => {
	const tag = row.trend === "turning" || row.trend === "picking" ? WORDS.trend[row.trend] : null;
	return (
		<Box
			role="row"
			sx={[
				grid(columns.length, phone),
				linkedRow,
				(theme) => ({
					minHeight: 56,
					py: 0.75,
					bgcolor: theme.vars.palette.kosh.surface,
					borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
					"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
				}),
			]}
		>
			<Box role="cell" sx={[{ minWidth: 0 }, pinned(phone)]}>
				<Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 0.25 }}>
					<RowLink to={`${scriptPath(row.instrumentId)}${search}`}>{row.name}</RowLink>
					{tag && (
						<Tag tone={row.trend === "turning" ? "bad" : "new"} icon={row.trend === "turning" ? <IconAlert /> : undefined}>
							{tag}
						</Tag>
					)}
				</Box>
			</Box>
			{columns.map((c) => {
				const gap = row.gaps[c.period] ?? null;
				return (
					<Box key={c.period} role="cell" sx={{ textAlign: "right", fontSize: "0.8125rem", fontWeight: 600 }}>
						{gap === null ? (
							<Typography variant="caption">{WORDS.noGap}</Typography>
						) : (
							<Gap value={gap} stacked />
						)}
					</Box>
				);
			})}
		</Box>
	);
};
