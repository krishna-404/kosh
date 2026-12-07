import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { HOLDINGS, KIND_OF_ONE } from "@frontend/copy/holdings.copy";
import { INFO } from "@frontend/copy/info.copy";
import { useBaseline } from "@frontend/modules/money/baseline.queries";
import type { ReactNode } from "react";
import { Explain } from "../components/Explain";
import {
	handValueWords,
	heldInWords,
	holdingPath,
	isChange,
	pointsOf,
	pointsWords,
	returnOf,
	type Sort,
	type SortKey,
	standingOf,
} from "./holdings.utils";
import { linkedRow, RowLink } from "./RowLink";

/**
 * The board's columns. Below a wide desktop there is no room for all six,
 * so "held in" moves under the name and the bar gives way to its figure.
 */
const rowGrid = {
	display: "grid",
	gridTemplateColumns: {
		md: "minmax(0,1fr) 104px 84px 96px 100px",
		lg: "minmax(0,1fr) 150px 110px 84px 200px 100px",
	},
	columnGap: 1.5,
	alignItems: "center",
	px: 2.5,
} as const;

const wideOnly = { display: { md: "none", lg: "block" } } as const;
const right = { textAlign: "right" } as const;

interface HoldingsTableProps {
	/** The rows to draw, already filtered, ordered and cut to length. */
	rows: readonly Holding[];
	/** The biggest gap against the baseline among all the rows — the longest bar. */
	largestGap: number;
	sort: Sort;
	onSort: (key: SortKey) => void;
	/** The scope, as a query string, carried to each script's page. */
	search: string;
	/** "Showing 9 of 41", the sold checkbox, "Show all". */
	footer: ReactNode;
	/** The rows under headings (by sector) instead of `rows` alone. */
	sections?: readonly HoldingSection[];
	/** A muted line under a script's name. */
	noteOf?: (holding: Holding) => ReactNode;
	/** False over a window too short for yearly rates: the Return column is then each script's change. */
	yearly?: boolean;
}

/** Rows under a heading of their own, inside one table. */
export interface HoldingSection {
	key: string;
	header: ReactNode;
	rows: readonly Holding[];
}

/**
 * Desktop: one row per script — where it is held, what it is worth, its
 * return, and how it stands against the same money in the baseline. Laid out on a
 * grid with table roles, so the whole row can be one link and it still reads
 * row by row, column by column.
 */
export const HoldingsTable = ({
	rows,
	largestGap,
	sort,
	onSort,
	search,
	footer,
	sections,
	noteOf,
	yearly = true,
}: HoldingsTableProps) => {
	const baseline = useBaseline();
	return (
	<Box>
		<Box role="table" aria-label={HOLDINGS.tableLabel(baseline.short)}>
			<Box role="rowgroup">
				<Box
					role="row"
					sx={[
						rowGrid,
						(theme) => ({
							minHeight: 44,
							bgcolor: theme.vars.palette.kosh.surface2,
							color: theme.vars.palette.kosh.ink2,
							fontSize: "0.75rem",
							fontWeight: 700,
							letterSpacing: "0.05em",
							textTransform: "uppercase",
						}),
					]}
				>
					<Box role="columnheader">
						{HOLDINGS.columns.script}
						<Explain {...INFO.script} />
					</Box>
					<Box role="columnheader" sx={wideOnly}>
						{HOLDINGS.columns.heldIn}
					</Box>
					<SortHeader column="value" label={HOLDINGS.columns.value} sort={sort} onSort={onSort} />
					<SortHeader
						column="return"
						label={yearly ? HOLDINGS.columns.returns : HOLDINGS.columns.change}
						sort={sort}
						onSort={onSort}
						info={<Explain {...(yearly ? INFO.xirr : INFO.windowChange)} />}
					/>
					<Box role="columnheader" sx={{ textAlign: { md: "right", lg: "left" } }}>
						{HOLDINGS.columns.vs(baseline.short)}
						<Explain {...INFO.vsBaseline(baseline.words)} />
					</Box>
					<SortHeader
						column="effect"
						label={HOLDINGS.columns.effect}
						sort={sort}
						onSort={onSort}
						info={<Explain {...INFO.effect(baseline.words)} />}
					/>
				</Box>
			</Box>
			{(sections ?? [{ key: "", header: null, rows }]).map((section) => (
				<Box role="rowgroup" key={section.key}>
					{section.header && (
						<Box
							role="row"
							sx={(theme) => ({
								px: 2.5,
								py: 1.25,
								borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
								bgcolor: theme.vars.palette.kosh.surface2,
							})}
						>
							<Box role="cell">{section.header}</Box>
						</Box>
					)}
					{section.rows.map((holding) => (
						<HoldingRow
							key={holding.instrumentId}
							holding={holding}
							largestGap={largestGap}
							search={search}
							note={noteOf?.(holding)}
						/>
					))}
				</Box>
			))}
		</Box>
		{footer}
	</Box>
	);
};

interface SortHeaderProps {
	column: SortKey;
	label: string;
	sort: Sort;
	onSort: (key: SortKey) => void;
	/** An ⓘ after the name, outside the sort button. */
	info?: ReactNode;
}

/** A column that can be sorted: its name is the button, the arrow says which way it runs. */
const SortHeader = ({ column, label, sort, onSort, info }: SortHeaderProps) => {
	const active = sort.key === column;
	return (
		<Box
			role="columnheader"
			aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
			// The name ends where the figures under it end; the arrow sits before it, in the gap.
			sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center" }}
		>
			<ButtonBase
				onClick={() => onSort(column)}
				title={HOLDINGS.sortBy(label)}
				sx={(theme) => ({
					font: "inherit",
					letterSpacing: "inherit",
					textTransform: "inherit",
					color: active ? theme.vars.palette.kosh.ink : "inherit",
					minHeight: 44,
					flex: "none",
					borderRadius: 1,
					"&:hover": { color: theme.vars.palette.kosh.ink },
					"&:focus-visible": { outline: `2px solid ${theme.vars.palette.kosh.accent}`, outlineOffset: 2 },
				})}
			>
				<IconChevronDown
					aria-hidden
					sx={{
						fontSize: 18,
						visibility: active ? "visible" : "hidden",
						transform: active && sort.dir === "asc" ? "rotate(180deg)" : "none",
					}}
				/>
				{label}
			</ButtonBase>
			{info}
		</Box>
	);
};

interface HoldingRowProps {
	holding: Holding;
	largestGap: number;
	search: string;
	note?: ReactNode;
}

const HoldingRow = ({ holding, largestGap, search, note }: HoldingRowProps) => {
	const b = useBaseline().short;
	const heldIn = heldInWords(holding.heldIn) ?? HOLDINGS.notHeldNow;
	const points = pointsOf(holding);
	const standing = standingOf(holding);
	const rate = returnOf(holding);
	return (
		<Box
			role="row"
			sx={[
				rowGrid,
				linkedRow,
				(theme) => ({
					minHeight: 60,
					py: 0.75,
					borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
					"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
				}),
			]}
		>
			<Box role="cell" sx={{ minWidth: 0 }}>
				<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0.25 }}>
					<RowLink to={holdingPath(holding, search)}>{holding.name}</RowLink>
					{holding.sold && <Tag>{HOLDINGS.sold}</Tag>}
					{!holding.sold && holding.asset && (
									<Tag>{handValueWords(holding.asset.valuedOn)}</Tag>
								)}
								{!holding.sold && !holding.asset && holding.price === null && (
									<Tag tone="pending">{HOLDINGS.noMarketPrice}</Tag>
								)}
				</Box>
				<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
					{KIND_OF_ONE[holding.assetClass]}
					<Box component="span" sx={{ display: { md: "inline", lg: "none" } }}>{` · ${heldIn}`}</Box>
				</Typography>
				{note && (
					<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
						{note}
					</Typography>
				)}
			</Box>
			<Box role="cell" sx={[wideOnly, { minWidth: 0 }]}>
				<Typography variant="body2" sx={{ color: "text.secondary", overflowWrap: "anywhere" }}>
					{heldIn}
				</Typography>
			</Box>
			<Box role="cell" sx={right}>
				<Money value={holding.value} sx={{ fontWeight: 700 }} />
			</Box>
			<Box role="cell" sx={right}>
				{/* Green only when it beat the same money in the baseline; a loss is red whatever the baseline did. */}
				<Percent
					value={rate}
					sign={isChange(holding) ? "always" : "auto"}
					tone={rate !== null && rate < 0 ? "neg" : standing === "ahead" ? "pos" : "plain"}
					sx={{ fontWeight: 700 }}
				/>
			</Box>
			<Box role="cell" sx={{ minWidth: 0 }}>
				{points === null ? (
					<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
						{holding.since === null
							? HOLDINGS.notHeldThen
							: standing === null
								? HOLDINGS.notComparedYet(b)
								: HOLDINGS.noYearlyRate}
					</Typography>
				) : (
					<Box sx={{ display: "flex", alignItems: "center", gap: 1.25, justifyContent: { md: "flex-end", lg: "flex-start" } }}>
						<DivergingBar value={points} max={largestGap} width={96} sx={{ display: { md: "none", lg: "block" } }} />
						<Typography
							variant="numeric"
							component="span"
							sx={(theme) => ({
								fontSize: "0.8125rem",
								fontWeight: 700,
								whiteSpace: "nowrap",
								color: points < -0.0005 ? theme.vars.palette.kosh.neg : theme.vars.palette.kosh.ink,
							})}
						>
							{pointsWords(points)}
						</Typography>
					</Box>
				)}
			</Box>
			<Box role="cell" sx={right}>
				<Money value={holding.effect} sign="always" tone="auto" sx={{ fontSize: "0.8125rem", fontWeight: 700 }} />
			</Box>
		</Box>
	);
};
