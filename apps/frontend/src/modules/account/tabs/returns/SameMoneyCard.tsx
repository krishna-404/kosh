import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney, } from "@connected-repo/ui-mui/format/money";
import { type BarColor, ProgressTrack } from "@connected-repo/ui-mui/kosh/Bars";
import { type ChartPins, LineChart, type LineSeries } from "@connected-repo/ui-mui/kosh/LineChart";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { useBaseline } from "@frontend/modules/money/baseline.queries";
import { Explain } from "@frontend/modules/money/components/Explain";
import { standingOf, whyNoFigure } from "@frontend/modules/money/overview/overview.utils";
import type { ReactNode } from "react";
import { aheadParts, aheadSentence, benchmarkTone, countFlows, sameMoneyLine } from "../../account.utils";

type Tone = LineSeries["tone"];

/** Each line's bar in the colour the chart draws it in. */
const BAR: Record<Tone, BarColor> = { you: "accent", nifty: "nifty", gold: "gold", alt: "alt" };

type Standing = ReturnType<typeof standingOf>;

interface Row {
	key: string;
	name: string;
	/** For the narrow label column on a phone. */
	short: string;
	tone: Tone;
	value: string | null;
	rate: number | null;
	/** How the person's money stands against this line; null for the person's own line. */
	standing: Standing | null;
	main: boolean;
}

/** The line key beside a name: the same colour the chart draws that series in. */
const LineKey = ({ tone }: { tone: Tone }) => (
	<Box
		component="span"
		aria-hidden
		sx={(theme) => {
			const k = theme.vars.palette.kosh;
			return {
				display: "inline-block",
				width: 22,
				height: "3.5px",
				flex: "none",
				borderRadius: 2,
				bgcolor: { you: k.seriesYou, nifty: k.seriesNifty, gold: k.seriesGold, alt: k.seriesAlt }[tone],
			};
		}}
	/>
);

interface SameMoneyCardProps {
	returns: Returns;
	/** Lets a period be picked on the chart: its first and last ISO date. Without it nothing can be picked. */
	onSelectRange?: (from: string, to: string) => void;
	/** What the person's own line is called: this account, unless it is a wider selection. */
	you?: { name: string; short: string };
	/** Drawn at the foot of the card, under the rows: how the money moved. */
	children?: ReactNode;
}

/**
 * "If the same money had gone elsewhere": this account against each
 * baseline on the very same deposits and withdrawals — the chart, with a
 * pin on each day money went in or out, then one row per line, biggest
 * first: what it is (or would be) worth as a bar and in rupees, its rate,
 * and for each baseline how far ahead of or behind it the person's money is,
 * in words.
 * The baselines are the header's; this card has no picker of its own.
 */
export const SameMoneyCard = ({
	returns,
	onSelectRange,
	you = { name: ACCOUNT.thisAccount, short: ACCOUNT.thisShort },
	children,
}: SameMoneyCardProps) => {
	const theme = useTheme();
	const baseline = useBaseline();
	const phone = useMediaQuery(theme.breakpoints.down("md"));

	// Under a year, yearly rates would mislead: the rows show values only.
	const withRate = !returns.flags.shortWindow;
	const rows: Row[] = [
		{
			key: "you",
			name: you.name,
			short: you.short,
			tone: "you",
			value: returns.value,
			rate: returns.xirr,
			standing: null,
			main: true,
		},
		...returns.benchmarks.map((benchmark) => ({
			key: benchmark.slug,
			name: benchmark.name,
			short: benchmark.name,
			tone: benchmarkTone(benchmark.slug),
			value: benchmark.value,
			rate: benchmark.xirr,
			standing: standingOf(benchmark, returns.flags.pricesLoading),
			main: benchmark.slug === baseline.slug,
		})),
	];
	// Biggest first, as the money would stand today: the person's own line among them.
	const byValue = rows
		.map((row) => ({ ...row, amount: row.value === null ? null : Number(row.value) }))
		.sort((a, b) => (b.amount ?? Number.NEGATIVE_INFINITY) - (a.amount ?? Number.NEGATIVE_INFINITY));
	const top = Math.max(0, ...byValue.map((row) => row.amount ?? 0));

	const series: LineSeries[] = [
		{ key: "you", name: you.name, tone: "you", emphasis: true, values: returns.chart.you },
		...returns.chart.benchmarks.map((line) => ({
			key: line.slug,
			name: returns.benchmarks.find((b) => b.slug === line.slug)?.name ?? line.slug,
			tone: benchmarkTone(line.slug),
			values: line.values,
		})),
	];

	const pins: ChartPins = {
		items: returns.chart.flows,
		describe: (pin) => MONEY.chartPin(formatMoney(Math.abs(pin.amount)), pin.amount > 0, pin.count),
		heading: MONEY.chartPins,
		more: MONEY.chartPinsMore,
	};

	const ahead = aheadParts(returns.benchmarks);

	return (
		<SectionCard>
			<Box sx={{ display: "flex", flexDirection: "column", gap: { xs: 2, md: 2.25 } }}>
				<Box>
					<Typography variant="eyebrow" component="div">
						{ACCOUNT.sameMoneyEyebrow}
					</Typography>
					<Typography variant="h2" sx={{ mt: 0.5 }}>
						{ACCOUNT.sameMoneyTitle}
						<Explain {...INFO.sameMoney(baseline.words)} />
					</Typography>
					<Typography variant="body2" sx={{ mt: 0.5 }}>
						{sameMoneyLine(countFlows(returns.trail.flows, returns.moved.opening))}
					</Typography>
				</Box>

				<LineChart
					dates={returns.chart.dates}
					series={series}
					// On desktop the rows below name every series beside its line colour.
					hideLegend={!phone}
					height={phone ? 200 : 230}
					labels={{
						summary: [
							ACCOUNT.chartSummary(
								rows.flatMap((row) =>
									row.value === null ? [] : [ACCOUNT.chartPart(row.name, formatMoney(row.value))],
								),
							),
							aheadSentence(ahead),
						]
							.filter(Boolean)
							.join(" "),
						showTable: MONEY.chartShowTable,
						hideTable: MONEY.chartHideTable,
						date: MONEY.chartDate,
						selectHint: MONEY.chartSelectHint,
						range: MONEY.chartRange,
					}}
					pins={pins}
					onSelectRange={onSelectRange}
					formatValue={(value) => formatMoney(value)}
					formatTick={(value) => formatMoney(value, { notation: "compact" })}
					formatDate={formatDate}
				/>

				<Box
					component="ul"
					sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: 1.5 }}
				>
					{byValue.map((row) => (
						<Box
							component="li"
							key={row.key}
							sx={{
								display: "grid",
								gridTemplateColumns: {
									xs: "minmax(96px, 132px) minmax(40px, 1fr) max-content",
									md: "minmax(180px, 260px) minmax(80px, 1fr) minmax(150px, max-content)",
								},
								alignItems: "center",
								columnGap: { xs: 1.5, md: 2.5 },
							}}
						>
							<Box sx={{ minWidth: 0 }}>
								<Typography
									variant="body2"
									noWrap
									sx={{
										display: "flex",
										alignItems: "center",
										gap: 1,
										color: "text.primary",
										fontWeight: row.key === "you" || row.main ? 700 : 500,
									}}
								>
									{!phone && <LineKey tone={row.tone} />}
									{phone ? row.short : row.name}
								</Typography>
								{withRate && row.rate !== null && (
									<Typography variant="caption" component="div" noWrap>
										<Percent value={row.rate} tone={row.standing ? "plain" : "auto"} /> {MONEY.aYear}
									</Typography>
								)}
							</Box>
							<ProgressTrack
								value={row.amount === null || top <= 0 ? 0 : Math.max(0, row.amount) / top}
								color={BAR[row.tone]}
								ariaLabel={row.name}
							/>
							<Box sx={{ textAlign: "right", whiteSpace: "nowrap" }}>
								<Typography variant="body2" component="div" sx={{ color: "text.primary", fontWeight: 700 }}>
									<Money value={row.value} notation={phone ? "compact" : "full"} />
								</Typography>
								<Typography variant="caption" component="div">
									{row.standing === null ? (
										ACCOUNT.whatHappened
									) : row.standing.state === "none" ? (
										whyNoFigure(row.standing)
									) : row.standing.state === "level" ? (
										OVERVIEW.standing.level
									) : (
										<>
											<Money
												value={row.standing.amount}
												notation="compact"
												tone={row.standing.state === "ahead" ? "pos" : "neg"}
												sx={{ fontWeight: 700, fontSize: "inherit" }}
											/>{" "}
											{row.standing.state === "ahead" ? MONEY.ahead : MONEY.behind}
										</>
									)}
								</Typography>
							</Box>
						</Box>
					))}
				</Box>
				{children}
			</Box>
		</SectionCard>
	);
};
