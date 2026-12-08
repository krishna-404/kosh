import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { IconChevronRight } from "@connected-repo/ui-mui/kosh/icons";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { scriptPath } from "@frontend/copy/nav.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import type { ReactNode } from "react";
import { useBaseline } from "../baseline.queries";
import { heldInWords } from "./holdings.utils";
import { linkedRow, RowLink } from "./RowLink";
import { SortHeader } from "./SortHeader";
import { inkOf, keptLean, leanOf, type SoldSortKey, type SoldSorts, soldWhen } from "./sold.utils";

interface SoldListProps {
	/** The rows to draw, already ordered and cut to length. */
	rows: readonly SoldScript[];
	/** The columns it is sorted by, first the one that decides. */
	sorts: SoldSorts;
	/** `add`: shift was held, to sort by the column as well. */
	onSort: (key: SoldSortKey, add: boolean) => void;
	/** The scope, as a query string, carried to each script's page. */
	search: string;
	footer: ReactNode;
}

/** One verdict on one script, ready to show: its words, which way it went, the two changes behind it. */
interface Judgement {
	words: string;
	lean: ReturnType<typeof leanOf>;
	changes: string | null;
}

const money = (amount: number): string => formatMoney(Math.abs(amount));
/** A change, signed; a dash where there is none. */
const pct = (n: number | null): string => (n === null ? "—" : formatPercent(n, { sign: "always" }));

const compact = (amount: number | string): string => formatMoney(amount, { notation: "compact" });

/** What the sales made: "₹12,300 profit", over "Paid ₹1.2 L · +10.3%". */
const resultOf = (script: SoldScript): Judgement => {
	const gain = script.held?.gain ?? null;
	const lean = leanOf(gain);
	const n = Number(gain);
	return {
		words:
			lean === null
				? SOLD.notKnown
				: lean === "level"
					? SOLD.evenAmount
					: lean === "up"
						? SOLD.profitAmount(money(n))
						: SOLD.lossAmount(money(n)),
		lean,
		changes:
			script.held === null ? null : SOLD.paidChange(compact(script.held.boughtFor), pct(script.held.change)),
	};
};

/** Before the sale, against the baseline: "₹1,150 ahead of NIFTY", over "Shares +21.5% · NIFTY +10.0%". */
const heldOf = (script: SoldScript, b: string): Judgement => {
	const lead = script.held?.vsBaseline ?? null;
	const lean = leanOf(lead);
	const n = Number(lead);
	return {
		words:
			lean === null
				? SOLD.notKnown
				: lean === "level"
					? SOLD.levelWith(b)
					: lean === "up"
						? SOLD.aheadAmount(money(n), b)
						: SOLD.behindAmount(money(n), b),
		lean,
		changes:
			lean === null
				? null
				: SOLD.heldChanges(pct(script.held?.change ?? null), pct(script.held?.baselineChange ?? null), b),
	};
};

/**
 * Had it been kept to today: right to sell, or better kept, by how far the
 * kept shares' change and the portfolio's lie apart — over the three changes.
 */
const keptOf = (script: SoldScript, b: string): Judgement => {
	const k = script.ifKept;
	// Up is good news: kept, the shares would have done worse than the portfolio.
	const lean = keptLean(k.gap);
	const points = formatPercent(Math.abs(k.gap ?? 0), { suffix: " pts" });
	return {
		words:
			lean === null
				? SOLD.notKnown
				: lean === "level"
					? SOLD.noDifference
					: lean === "up"
						? SOLD.rightToSell(points)
						: SOLD.betterKept(points),
		lean,
		changes:
			lean === null ? null : SOLD.keptChanges(pct(k.keptChange), pct(k.portfolioChange), pct(k.baselineChange), b),
	};
};

/**
 * Each script sold: what the sales made, whether buying and selling it did
 * better than the same money in the baseline, and whether selling was right.
 * The row opens the script. Below a wide screen each row lists the three.
 */
export const SoldList = ({ rows, sorts, onSort, search, footer }: SoldListProps) => {
	const b = useBaseline().short;
	const theme = useTheme();
	const narrow = useMediaQuery(theme.breakpoints.down("lg"));
	return (
		<Box>
			{narrow ? (
				<Box component="ul" aria-label={SOLD.listLabel(b)} sx={{ listStyle: "none", m: 0, p: 0 }}>
					{rows.map((script) => (
						<ListedRow key={script.instrumentId} script={script} b={b} search={search} />
					))}
				</Box>
			) : (
				<Box role="table" aria-label={SOLD.listLabel(b)}>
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
							<SortHeader column="sold" label={SOLD.columns.script} sorts={sorts} onSort={onSort} multi align="start" />
							<SortHeader column="result" label={SOLD.columns.result} sorts={sorts} onSort={onSort} multi />
							<SortHeader column="held" label={SOLD.columns.held(b)} sorts={sorts} onSort={onSort} multi />
							<SortHeader column="kept" label={SOLD.columns.kept} sorts={sorts} onSort={onSort} multi />
						</Box>
					</Box>
					<Box role="rowgroup">
						{rows.map((script) => (
							<TableRow key={script.instrumentId} script={script} b={b} search={search} />
						))}
					</Box>
				</Box>
			)}
			{footer}
		</Box>
	);
};

const rowGrid = {
	display: "grid",
	gridTemplateColumns: {
		lg: "minmax(0,1fr) 170px 230px 260px",
		xl: "minmax(0,1fr) 200px 260px 290px",
	},
	columnGap: 2,
	alignItems: "center",
	px: 2.5,
} as const;

/** The name, linked, with "Some still held" when only part was sold. */
const Name = ({ script, search }: { script: SoldScript; search: string }) => (
	<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0.25 }}>
		<RowLink to={`${scriptPath(script.instrumentId)}${search}`}>{script.name}</RowLink>
		{script.stillHeld && <Tag>{SOLD.stillHeld}</Tag>}
	</Box>
);

/** A verdict in the colour of its news; bold when there is one. */
const Verdict = ({ judgement }: { judgement: Judgement }) => (
	<Typography
		variant="numeric"
		component="div"
		sx={(theme) => ({
			fontSize: "0.8125rem",
			fontWeight: judgement.lean === null ? 400 : 700,
			whiteSpace: "nowrap",
			color: theme.vars.palette.kosh[inkOf(judgement.lean)],
		})}
	>
		{judgement.words}
	</Typography>
);

const ListedRow = ({ script, b, search }: { script: SoldScript; b: string; search: string }) => (
	<Box
		component="li"
		sx={[
			linkedRow,
			(theme) => ({
				display: "flex",
				alignItems: "center",
				gap: 1,
				pl: 2,
				pr: 1,
				py: 1.5,
				"& + &": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
				"&:active": { bgcolor: theme.vars.palette.kosh.surface2 },
			}),
		]}
	>
		<Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.75 }}>
			<Box>
				<Name script={script} search={search} />
				<Typography variant="caption" component="div" sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
					{soldWhen(script)}
				</Typography>
			</Box>
			<Box
				component="dl"
				sx={{
					m: 0,
					display: "grid",
					gridTemplateColumns: { xs: "minmax(0, 1fr) auto", sm: "repeat(3, minmax(0, 1fr))" },
					gridAutoFlow: { sm: "column" },
					gridTemplateRows: { sm: "auto auto" },
					columnGap: 1.5,
					rowGap: 0.25,
				}}
			>
				{[
					[SOLD.columns.result, resultOf(script)] as const,
					[SOLD.columns.held(b), heldOf(script, b)] as const,
					[SOLD.columns.kept, keptOf(script, b)] as const,
				].map(([label, judgement]) => [
					<Typography
						key={`${label}-label`}
						variant="caption"
						component="dt"
						noWrap
						sx={{ color: "text.secondary", minWidth: 0 }}
					>
						{label}
					</Typography>,
					<Box key={`${label}-value`} component="dd" sx={{ m: 0, textAlign: { xs: "right", sm: "left" } }}>
						<Verdict judgement={judgement} />
					</Box>,
				])}
			</Box>
		</Box>
		<IconChevronRight aria-hidden sx={(theme) => ({ flex: "none", color: theme.vars.palette.kosh.ink3 })} />
	</Box>
);

/** A verdict's cell: the verdict, and the two changes under it. */
const JudgementCell = ({ judgement }: { judgement: Judgement }) => (
	<Box role="cell" sx={{ textAlign: "right", minWidth: 0 }}>
		<Verdict judgement={judgement} />
		{judgement.changes && (
			<Typography variant="caption" component="div" noWrap sx={{ color: "text.secondary" }}>
				{judgement.changes}
			</Typography>
		)}
	</Box>
);

const TableRow = ({ script, b, search }: { script: SoldScript; b: string; search: string }) => (
	<Box
		role="row"
		sx={[
			rowGrid,
			linkedRow,
			(theme) => ({
				minHeight: 64,
				py: 1,
				borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
				"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
			}),
		]}
	>
		<Box role="cell" sx={{ minWidth: 0 }}>
			<Name script={script} search={search} />
			<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
				{[soldWhen(script), heldInWords(script.soldFrom)].filter(Boolean).join(" · ")}
			</Typography>
		</Box>
		<JudgementCell judgement={resultOf(script)} />
		<JudgementCell judgement={heldOf(script, b)} />
		<JudgementCell judgement={keptOf(script, b)} />
	</Box>
);
