import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { IconChevronRight } from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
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
import { inkOf, intoWords, leanOf, soldWhen } from "./sold.utils";

interface SoldListProps {
	/** The rows to draw, in the server's order (newest sale first), cut to length. */
	rows: readonly SoldScript[];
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

/** "Paid off ₹1,020", "Cost ₹6,120", "Level", or what stands in for a missing figure. */
const againstKeeping = (amount: string | null, missing: string) => {
	const lean = leanOf(amount);
	const n = Number(amount);
	return {
		lean,
		words:
			lean === null
				? missing
				: lean === "level"
					? SOLD.levelAmount
					: lean === "up"
						? SOLD.paidOffAmount(money(n))
						: SOLD.costAmount(money(n)),
	};
};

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
		changes:
			lean === null
				? null
				: SOLD.heldChanges(pct(script.held?.change ?? null), pct(script.held?.baselineChange ?? null), b),
	};
};

/** The switch against keeping: "Paid off ₹1,020", over "Kept −12.5% · GAMMAX −4.0%". */
const switchOf = (script: SoldScript): Judgement => {
	const verdict = againstKeeping(script.after.result, SOLD.noPrice);
	return {
		...verdict,
		changes:
			verdict.lean === null
				? null
				: SOLD.switchChanges(pct(script.after.keptChange), intoWords(script.after.into), pct(script.after.insteadChange)),
	};
};

/** The baseline against keeping, had the money gone into it: "Paid off ₹3,300", over "Kept −12.5% · NIFTY +15.0%". */
const afterBaselineOf = (script: SoldScript, b: string): Judgement => {
	const verdict = againstKeeping(script.after.vsBaseline, script.after.kept === null ? SOLD.noPrice : SOLD.notKnown);
	return {
		...verdict,
		changes:
			verdict.lean === null
				? null
				: SOLD.afterBaselineChanges(pct(script.after.keptChange), pct(script.after.baselineChange), b),
	};
};

/**
 * Each script sold, judged apart: while held, against the same money in the
 * baseline; after the sale, the switch (what the money went into) and the
 * baseline, each against keeping the shares. The row opens the script. Three
 * verdicts need room: below a wide screen each row lists them.
 */
export const SoldList = ({ rows, search, footer }: SoldListProps) => {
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
									py: 0.75,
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
								{SOLD.columns.switched}
							</Box>
							<Box role="columnheader" sx={right}>
								{SOLD.columns.afterBaseline(b)}
							</Box>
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
		lg: "minmax(0,1fr) 104px 184px 196px 184px",
		xl: "minmax(0,1fr) 120px 208px 232px 208px",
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
					{`${SOLD.soldFor(formatMoney(script.soldFor, { notation: "compact" }))} · ${soldWhen(script)}`}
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
					[SOLD.columns.held(b), heldOf(script, b)] as const,
					[SOLD.switchLabel(intoWords(script.after.into)), switchOf(script)] as const,
					[SOLD.columns.afterBaseline(b), afterBaselineOf(script, b)] as const,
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
		<Box role="cell" sx={right}>
			<Money value={script.soldFor} sx={{ fontWeight: 700 }} />
		</Box>
		<JudgementCell judgement={heldOf(script, b)} />
		<JudgementCell judgement={switchOf(script)} />
		<JudgementCell judgement={afterBaselineOf(script, b)} />
	</Box>
);
