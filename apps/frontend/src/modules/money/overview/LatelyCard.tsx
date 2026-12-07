import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import {
	MOVE_PERIODS,
	type MovePeriod,
	type Moves,
	type ScriptMove,
} from "@connected-repo/zod-schemas/kosh/moves.zod";
import { MONEY } from "@frontend/copy/money.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { type ReactNode, useState } from "react";
import { Link as RouterLink } from "react-router";
import { useBaseline } from "../baseline.queries";
import { shownScripts, spanWords } from "./lately.utils";
import { largest, staleSx } from "./overview.utils";

const WORDS = OVERVIEW.lately;

interface LatelyCardProps {
	moves: Moves | undefined;
	isPending: boolean;
	/** What to say when the moves could not be loaded; null when they were. */
	failed: string | null;
	onRetry: () => void;
	/** These are still the moves of the selection being left. */
	stale: boolean;
	/** The scope and period, as a query string, carried to a script. */
	search: string;
	phone: boolean;
}

/** One figure with its label above it. */
const Figure = ({ label, children }: { label: string; children: ReactNode }) => (
	<Box sx={{ display: "flex", flexDirection: "column", gap: 0.25, minWidth: 0 }}>
		<Typography variant="caption">{label}</Typography>
		{children}
	</Box>
);

/** One script: its own price move, how far that is from the baseline's, and what it did to what is held. */
const Row = ({ script, max, search, phone }: { script: ScriptMove; max: number; search: string; phone: boolean }) => (
	<li>
		<ButtonBase
			component={RouterLink}
			to={`${scriptPath(script.instrumentId)}${search}`}
			sx={(theme) => ({
				display: "grid",
				gridTemplateColumns: phone ? "minmax(0, 1fr) 64px 64px" : "minmax(0, 1fr) 110px 76px 86px 104px",
				alignItems: "center",
				gap: phone ? 1.25 : 1.5,
				width: "100%",
				minHeight: phone ? 56 : 48,
				px: 2.5,
				py: 0.75,
				textAlign: "left",
				transition: theme.transitions.create("background-color", { duration: 200 }),
				"&:hover": { bgcolor: theme.vars.palette.kosh.surface2 },
				"&.Mui-focusVisible": { outlineOffset: -2 },
			})}
		>
			<Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
				<Typography variant="subtitle2" component="div">
					{script.name}
				</Typography>
				{script.symbol !== script.name && (
					<Typography variant="caption" component="div">
						{script.symbol}
					</Typography>
				)}
			</Box>
			{!phone && <DivergingBar value={script.versus ?? 0} max={max} width={110} />}
			<Percent value={script.move} sign="always" sx={{ textAlign: "right", fontSize: "0.8125rem" }} />
			<Percent
				value={script.versus}
				sign="always"
				suffix=" pts"
				tone="auto"
				sx={{ textAlign: "right", fontWeight: 700, fontSize: "0.8125rem" }}
			/>
			{!phone && (
				<Money
					value={script.change}
					sign="always"
					sx={(theme) => ({ textAlign: "right", fontSize: "0.8125rem", color: theme.vars.palette.kosh.ink2 })}
				/>
			)}
		</ButtonBase>
	</li>
);

/**
 * How things moved lately — the latest market day, this week, month, quarter
 * or year: the selection's gain and return against the baseline over the
 * same days, then each script held now by its own price move, the weakest
 * against the baseline first, so the ones falling behind are seen.
 */
export const LatelyCard = ({ moves, isPending, failed, onRetry, stale, search, phone }: LatelyCardProps) => {
	const b = useBaseline().short;
	const [chosen, setChosen] = useState<MovePeriod>("day");
	const [all, setAll] = useState(false);

	if (failed)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={onRetry}>
						{MONEY.retry}
					</Button>
				}
			>
				{failed}
			</Banner>
		);
	if (isPending || !moves) return <Skeleton variant="rounded" height={320} sx={{ borderRadius: 2.5 }} />;
	if (moves.empty) return null;

	const switcher = (
		<Segmented<MovePeriod>
			ariaLabel={WORDS.periodLabel}
			value={chosen}
			onChange={(period) => {
				setChosen(period);
				setAll(false);
			}}
			size="sm"
			fullWidth={phone}
			options={MOVE_PERIODS.map((period) => ({ value: period, label: WORDS.period[period] }))}
		/>
	);
	const period = moves.periods.find((p) => p.period === chosen);

	return (
		<Box aria-busy={stale} sx={staleSx(stale)}>
		<SectionCard
			padding="none"
			title={WORDS.title}
			subtitle={period ? spanWords(period) : undefined}
			action={phone ? undefined : switcher}
		>
			{phone && <Box sx={{ px: 2.5, pb: 1.5 }}>{switcher}</Box>}
			{!period ? (
				<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
					{WORDS.noMarket(b)}
				</Typography>
			) : (
				<>
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: phone ? "repeat(2, minmax(0, 1fr))" : "repeat(4, minmax(0, max-content))",
							columnGap: 4,
							rowGap: 1.5,
							px: 2.5,
							pb: 2,
						}}
					>
						<Figure label={WORDS.gain}>
							<Money value={period.portfolio.change} sign="always" tone="auto" figure />
						</Figure>
						<Figure label={WORDS.yours}>
							<Percent value={period.portfolio.move} sign="always" tone="auto" figure />
						</Figure>
						<Figure label={WORDS.baseline(b)}>
							<Percent value={period.baseline} sign="always" figure />
						</Figure>
						<Figure label={WORDS.versus(b)}>
							<Percent value={period.portfolio.versus} sign="always" suffix=" pts" tone="auto" figure />
						</Figure>
					</Box>
					<Typography variant="caption" component="p" sx={{ px: 2.5, pb: 1.5, m: 0 }}>
						{WORDS.gainNote}
					</Typography>
					{period.scripts.length === 0 ? (
						<Typography variant="body2" sx={{ px: 2.5, pb: 2.5 }}>
							{WORDS.noScripts}
						</Typography>
					) : (
						<Scripts period={period} b={b} all={all} onAll={setAll} search={search} phone={phone} />
					)}
				</>
			)}
		</SectionCard>
		</Box>
	);
};

interface ScriptsProps {
	period: Moves["periods"][number];
	b: string;
	all: boolean;
	onAll: (all: boolean) => void;
	search: string;
	phone: boolean;
}

const Scripts = ({ period, b, all, onAll, search, phone }: ScriptsProps) => {
	const shown = shownScripts(period.scripts, all);
	const max = largest(period.scripts.map((s) => s.versus));
	const compared = period.ahead + period.behind;
	return (
		<Box sx={(theme) => ({ borderTop: `1px solid ${theme.vars.palette.kosh.line}` })}>
			<Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, px: 2.5, pt: 1.5, pb: 0.5 }}>
				<Typography variant="subtitle2">{WORDS.scriptsTitle(b)}</Typography>
				{compared > 0 && (
					<Typography variant="caption" sx={{ flex: "none" }}>
						{WORDS.behindCount(period.behind, compared, b)}
					</Typography>
				)}
			</Box>
			<Box
				aria-hidden
				sx={{
					display: "grid",
					gridTemplateColumns: phone ? "minmax(0, 1fr) 64px 64px" : "minmax(0, 1fr) 110px 76px 86px 104px",
					gap: phone ? 1.25 : 1.5,
					px: 2.5,
					pb: 0.5,
					"& > *": { textAlign: "right" },
				}}
			>
				<span />
				{!phone && <span />}
				<Typography variant="caption">{WORDS.colMove}</Typography>
				<Typography variant="caption">{WORDS.versus(b)}</Typography>
				{!phone && <Typography variant="caption">{WORDS.colChange}</Typography>}
			</Box>
			<Box
				component="ul"
				sx={(theme) => ({
					listStyle: "none",
					m: 0,
					p: 0,
					"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
				})}
			>
				{shown.map((script) => (
					<Row key={script.instrumentId} script={script} max={max} search={search} phone={phone} />
				))}
			</Box>
			{period.scripts.length > shown.length || all ? (
				<Box sx={{ px: 1.5, py: 1 }}>
					<Button variant="text" onClick={() => onAll(!all)}>
						{all ? WORDS.showFewer : WORDS.showAll(period.scripts.length)}
					</Button>
				</Box>
			) : null}
		</Box>
	);
};
