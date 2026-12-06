import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconChevronRight } from "@connected-repo/ui-mui/kosh/icons";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SoldScript } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { INFO } from "@frontend/copy/info.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import type { ReactNode } from "react";
import { Explain } from "../components/Explain";
import { heldInWords } from "./holdings.utils";
import { linkedRow, RowLink } from "./RowLink";
import { keptOf, soldWhen, type Verdict, verdictOf } from "./sold.utils";

interface SoldListProps {
	/** The rows to draw, in the server's order (largest result first), cut to length. */
	rows: readonly SoldScript[];
	/** The biggest result among all the rows — the longest bar. */
	largest: number;
	/** Phone rows or the desktop table. */
	phone: boolean;
	/** The scope, as a query string, carried to each script's page. */
	search: string;
	footer: ReactNode;
}

/**
 * Each script sold: what the sales brought in, what the same shares would
 * come to kept, and so what selling saved or cost. The row opens the script.
 */
export const SoldList = ({ rows, largest, phone, search, footer }: SoldListProps) => (
	<Box>
		{phone ? (
			<Box component="ul" aria-label={SOLD.listLabel} sx={{ listStyle: "none", m: 0, p: 0 }}>
				{rows.map((script) => (
					<PhoneRow key={script.instrumentId} script={script} search={search} />
				))}
			</Box>
		) : (
			<Box role="table" aria-label={SOLD.listLabel}>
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
							{SOLD.columns.kept}
							<Explain {...INFO.keptInstead} />
						</Box>
						<Box role="columnheader" sx={right}>
							{SOLD.columns.since}
						</Box>
						<Box role="columnheader" sx={right}>
							{SOLD.columns.result}
						</Box>
					</Box>
				</Box>
				<Box role="rowgroup">
					{rows.map((script) => (
						<TableRow key={script.instrumentId} script={script} largest={largest} search={search} />
					))}
				</Box>
			</Box>
		)}
		{footer}
	</Box>
);

const rowGrid = {
	display: "grid",
	gridTemplateColumns: {
		md: "minmax(0,1fr) 104px 112px 88px 132px",
		lg: "minmax(0,1fr) 120px 128px 96px 232px",
	},
	columnGap: 1.5,
	alignItems: "center",
	px: 2.5,
} as const;

const right = { textAlign: "right" } as const;

/** The colour of a verdict: good news, bad news, level, or no figure. */
const inkOf = (verdict: Verdict | null) =>
	verdict === "saved" ? "pos" : verdict === "cost" ? "neg" : verdict === "level" ? "ink" : "ink3";

/** "Saved ₹1,500", "Cost ₹2,000", "Level", or that there is no price today. */
const verdictWords = (script: SoldScript): string => {
	const verdict = verdictOf(script.result);
	if (verdict === null) return SOLD.noPrice;
	if (verdict === "level") return SOLD.levelAmount;
	const amount = formatMoney(Math.abs(Number(script.result)));
	return verdict === "saved" ? SOLD.savedAmount(amount) : SOLD.costAmount(amount);
};

/** The name, linked, with "Some still held" when only part was sold. */
const Name = ({ script, search }: { script: SoldScript; search: string }) => (
	<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0.25 }}>
		<RowLink to={`${scriptPath(script.instrumentId)}${search}`}>{script.name}</RowLink>
		{script.stillHeld && <Tag>{SOLD.stillHeld}</Tag>}
	</Box>
);

const PhoneRow = ({ script, search }: { script: SoldScript; search: string }) => {
	const verdict = verdictOf(script.result);
	return (
		<Box
			component="li"
			sx={[
				linkedRow,
				(theme) => ({
					display: "flex",
					alignItems: "center",
					gap: 1,
					minHeight: 64,
					pl: 2,
					pr: 1,
					py: 1.25,
					"& + &": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
					"&:active": { bgcolor: theme.vars.palette.kosh.surface2 },
				}),
			]}
		>
			<Box sx={{ flex: 1, minWidth: 0 }}>
				<Name script={script} search={search} />
				<Typography
					variant="caption"
					component="div"
					sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
				>
					{`${SOLD.soldFor(formatMoney(script.soldFor, { notation: "compact" }))} · ${soldWhen(script)}`}
				</Typography>
			</Box>
			<Box sx={{ textAlign: "right", flex: "none" }}>
				<Typography
					variant="body2"
					component="div"
					sx={(theme) => ({
						fontSize: "0.8125rem",
						fontWeight: verdict === null ? 400 : 700,
						color: theme.vars.palette.kosh[inkOf(verdict)],
						whiteSpace: "nowrap",
					})}
				>
					{verdictWords(script)}
				</Typography>
				{script.sinceSold !== null && (
					<Typography variant="caption" component="div" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
						{SOLD.ifKept(formatPercent(script.sinceSold, { sign: "always" }))}
					</Typography>
				)}
			</Box>
			<IconChevronRight aria-hidden sx={(theme) => ({ flex: "none", color: theme.vars.palette.kosh.ink3 })} />
		</Box>
	);
};

const TableRow = ({ script, largest, search }: { script: SoldScript; largest: number; search: string }) => {
	const verdict = verdictOf(script.result);
	const kept = keptOf(script);
	const from = heldInWords(script.soldFrom);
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
				<Name script={script} search={search} />
				<Typography variant="caption" component="div" sx={{ color: "text.secondary" }}>
					{[soldWhen(script), from].filter(Boolean).join(" · ")}
				</Typography>
			</Box>
			<Box role="cell" sx={right}>
				<Money value={script.soldFor} sx={{ fontWeight: 700 }} />
			</Box>
			<Box role="cell" sx={right}>
				{kept === null ? (
					<Typography variant="caption" sx={{ color: "text.secondary" }}>
						{SOLD.noPrice}
					</Typography>
				) : (
					<Money value={kept} sx={{ fontWeight: 700 }} />
				)}
			</Box>
			<Box role="cell" sx={right}>
				{/* How the kept shares did: plain, since up is bad news for the sale — the last column says which way it went. */}
				<Percent value={script.sinceSold} sign="always" tone="plain" />
			</Box>
			<Box
				role="cell"
				sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 1.25, minWidth: 0 }}
			>
				{script.result !== null && (
					<DivergingBar
						value={Number(script.result)}
						max={largest}
						width={88}
						sx={{ display: { md: "none", lg: "block" } }}
					/>
				)}
				<Typography
					variant="numeric"
					component="span"
					sx={(theme) => ({
						fontSize: "0.8125rem",
						fontWeight: verdict === null ? 400 : 700,
						whiteSpace: "nowrap",
						color: theme.vars.palette.kosh[inkOf(verdict)],
					})}
				>
					{verdictWords(script)}
				</Typography>
			</Box>
		</Box>
	);
};
