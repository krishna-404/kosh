import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconChevronRight } from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { scriptPath } from "@frontend/copy/nav.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import type { ReactNode } from "react";
import { useBaseline } from "../baseline.queries";
import { heldInWords } from "./holdings.utils";
import { linkedRow, RowLink } from "./RowLink";
import { inkOf, leanOf, soldWhen } from "./sold.utils";

interface SoldListProps {
	/** The rows to draw, in the server's order (newest sale first), cut to length. */
	rows: readonly SoldScript[];
	/** The biggest figure in each judgement among all the rows — each column's longest bar. */
	largest: { held: number; after: number };
	/** Phone rows or the desktop table. */
	phone: boolean;
	/** The scope, as a query string, carried to each script's page. */
	search: string;
	footer: ReactNode;
}

/** One judgement of one script, ready to show: its verdict, the two changes behind it, its signed figure. */
interface Judgement {
	words: string;
	lean: ReturnType<typeof leanOf>;
	changes: string | null;
	value: number | null;
}

const money = (amount: number): string => formatMoney(Math.abs(amount));
/** A change, signed; a dash where there is none. */
const pct = (n: number | null): string => (n === null ? "—" : formatPercent(n, { sign: "always" }));

/** While held, against the baseline: "Ahead ₹1,150", over "+21.5% · NIFTY +10.0%". */
const heldOf = (script: SoldScript, b: string): Judgement => {
	const lead = script.held?.vsBaseline ?? null;
	const lean = leanOf(lead);
	const n = Number(lead);
	return {
		words:
			lean === null
				? SOLD.notKnown
				: lean === "level"
					? SOLD.levelAmount
					: lean === "up"
						? SOLD.aheadAmount(money(n))
						: SOLD.behindAmount(money(n)),
		lean,
		changes: lean === null ? null : SOLD.heldChanges(pct(script.held?.change ?? null), pct(script.held?.baselineChange ?? null), b),
		value: lean === null ? null : n,
	};
};

/** After the sale, against the portfolio: "Paid off ₹5,100", over "Kept −12.5% · portfolio +30.0%". */
const afterOf = (script: SoldScript): Judgement => {
	const lean = leanOf(script.after.result);
	const n = Number(script.after.result);
	return {
		words:
			lean === null
				? SOLD.noPrice
				: lean === "level"
					? SOLD.levelAmount
					: lean === "up"
						? SOLD.paidOffAmount(money(n))
						: SOLD.costAmount(money(n)),
		lean,
		changes: lean === null ? null : SOLD.afterChanges(pct(script.after.keptChange), pct(script.after.portfolioChange)),
		value: lean === null ? null : n,
	};
};

/**
 * Each script sold, judged twice and apart: while held, against the same
 * money in the baseline; after the sale, against the portfolio. The row
 * opens the script.
 */
export const SoldList = ({ rows, largest, phone, search, footer }: SoldListProps) => {
	const b = useBaseline().short;
	return (
		<Box>
			{phone ? (
				<Box component="ul" aria-label={SOLD.listLabel(b)} sx={{ listStyle: "none", m: 0, p: 0 }}>
					{rows.map((script) => (
						<PhoneRow key={script.instrumentId} script={script} b={b} search={search} />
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
							<Box role="columnheader">{SOLD.columns.script}</Box>
							<Box role="columnheader" sx={right}>
								{SOLD.columns.soldFor}
							</Box>
							<Box role="columnheader" sx={right}>
								{SOLD.columns.held(b)}
							</Box>
							<Box role="columnheader" sx={right}>
								{SOLD.columns.after}
							</Box>
						</Box>
					</Box>
					<Box role="rowgroup">
						{rows.map((script) => (
							<TableRow key={script.instrumentId} script={script} b={b} largest={largest} search={search} />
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
		md: "minmax(0,1fr) 104px 176px 196px",
		lg: "minmax(0,1fr) 120px 248px 268px",
	},
	columnGap: 2,
	alignItems: "center",
	px: 2.5,
} as const;

const right = { textAlign: "right" } as const;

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

const PhoneRow = ({ script, b, search }: { script: SoldScript; b: string; search: string }) => (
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
		<Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
			<Box>
				<Name script={script} search={search} />
				<Typography variant="caption" component="div" sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
					{`${SOLD.soldFor(formatMoney(script.soldFor, { notation: "compact" }))} · ${soldWhen(script)}`}
				</Typography>
			</Box>
			<Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 1.5 }}>
				{[
					[SOLD.heldLabel, heldOf(script, b)] as const,
					[SOLD.afterLabel, afterOf(script)] as const,
				].map(([label, judgement]) => (
					<Box key={label}>
						<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
							{label}
						</Typography>
						<Verdict judgement={judgement} />
					</Box>
				))}
			</Box>
		</Box>
		<IconChevronRight aria-hidden sx={(theme) => ({ flex: "none", color: theme.vars.palette.kosh.ink3 })} />
	</Box>
);

/** A judgement's cell: the bar (on wide screens), the verdict, and the two changes under it. */
const JudgementCell = ({ judgement, max }: { judgement: Judgement; max: number }) => (
	<Box role="cell" sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 1.25, minWidth: 0 }}>
		{judgement.value !== null && (
			<DivergingBar value={judgement.value} max={max} width={64} sx={{ display: { md: "none", lg: "block" } }} />
		)}
		<Box sx={{ textAlign: "right", minWidth: 0 }}>
			<Verdict judgement={judgement} />
			{judgement.changes && (
				<Typography variant="caption" component="div" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
					{judgement.changes}
				</Typography>
			)}
		</Box>
	</Box>
);

const TableRow = ({
	script,
	b,
	largest,
	search,
}: {
	script: SoldScript;
	b: string;
	largest: SoldListProps["largest"];
	search: string;
}) => (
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
		<Box role="cell" sx={right}>
			<Money value={script.soldFor} sx={{ fontWeight: 700 }} />
		</Box>
		<JudgementCell judgement={heldOf(script, b)} max={largest.held} />
		<JudgementCell judgement={afterOf(script)} max={largest.after} />
	</Box>
);
