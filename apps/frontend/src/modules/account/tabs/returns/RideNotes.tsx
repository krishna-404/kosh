import { formatDate, formatMonth } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { CompareBar } from "@connected-repo/ui-mui/kosh/Bars";
import { ColumnBars } from "@connected-repo/ui-mui/kosh/ColumnBars";
import { InfoPart } from "@connected-repo/ui-mui/kosh/InfoButton";
import { LineChart } from "@connected-repo/ui-mui/kosh/LineChart";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { RiskDetail } from "@connected-repo/zod-schemas/kosh/risk.zod";
import { MONEY } from "@frontend/copy/money.copy";
import { RIDE } from "@frontend/copy/ride.copy";
import type { ReactNode } from "react";
import { benchmarkTone, formatRatio } from "../../account.utils";

// The notes behind "More about the return", worked through on the
// account's own figures: a few sentences, a small drawing, and the same
// figure for each benchmark over the very same days. Every number is the
// server's (`returns.risk.detail`); this only says and draws them.

const pct = (v: number) => formatPercent(v);
const monthOf = (month: string) => formatMonth(`${month}-01`);
const chartWords = (summary: string) => ({
	summary,
	showTable: MONEY.chartShowTable,
	hideTable: MONEY.chartHideTable,
	date: MONEY.chartDate,
});

const Lines = ({ lines }: { lines: readonly string[] }) => (
	<>
		{lines.map((line) => (
			<p key={line}>{line}</p>
		))}
	</>
);

/** The same figure for you and each benchmark over the same days: longer is more. Below zero has no bar. */
const Against = ({
	you,
	detail,
	pick,
	format,
}: {
	you: number | null;
	detail: RiskDetail;
	pick: (b: RiskDetail["benchmarks"][number]) => number | null;
	format: (value: number) => string;
}) => {
	const rows = [
		{ key: "you", name: RIDE.you, value: you, color: "accent" as const },
		...detail.benchmarks.map((b) => ({ key: b.slug, name: b.name, value: pick(b), color: benchmarkTone(b.slug) })),
	].filter((row): row is typeof row & { value: number } => row.value !== null);
	if (rows.length < 2) return null;
	const longest = Math.max(0, ...rows.map((row) => row.value)) || 1;
	return (
		<InfoPart heading={RIDE.against}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
				{rows.map((row) => (
					<CompareBar
						key={row.key}
						label={row.name}
						value={Math.max(0, row.value) / longest}
						figure={format(row.value)}
						color={row.color}
						emphasis={row.key === "you"}
					/>
				))}
			</Box>
		</InfoPart>
	);
};

/** Each month's result as a column; `down` mutes the ups, for a note about falls. */
const Months = ({ detail, summary, emphasis }: { detail: RiskDetail; summary: string; emphasis: "both" | "down" }) => {
	const first = detail.months[0];
	const last = detail.months.at(-1);
	if (!first || !last || detail.months.length < 2) return null;
	return (
		<ColumnBars
			columns={detail.months.map((m) => ({ key: m.month, value: m.value }))}
			summary={summary}
			formatTick={(v) => formatPercent(v, { decimals: 0, sign: v > 0 ? "always" : "auto" })}
			from={monthOf(first.month)}
			to={monthOf(last.month)}
			emphasis={emphasis}
		/>
	);
};

export interface RideNote {
	here: ReactNode;
	parts?: ReactNode;
}

/** The "Here" of each ride note, or nothing while there are too few market days to say it. */
export const rideNotes = (
	returns: Returns,
): Partial<Record<"twr" | "volatility" | "sharpe" | "sortino" | "fall", RideNote>> => {
	const d = returns.risk.detail;
	if (!d) return {};
	const { volatility, sharpe, sortino, maxDrawdown } = returns.risk;
	const dates = returns.chart.dates;
	const from = formatDate(returns.window.from);
	const out: Partial<Record<"twr" | "volatility" | "sharpe" | "sortino" | "fall", RideNote>> = {};

	const worth = d.growth.at(-1);
	if (returns.twr !== null && worth !== undefined) {
		let timing: string | null = null;
		if (returns.xirr !== null && d.timing !== null) {
			const gap = formatPercent(Math.abs(d.timing), { suffix: " pts" });
			timing =
				Math.abs(d.timing) < 0.005
					? RIDE.twr.sameTiming(pct(returns.xirr))
					: d.timing < 0
						? RIDE.twr.timingCost(pct(returns.xirr), gap)
						: RIDE.twr.timingHelped(pct(returns.xirr), gap);
		}
		out.twr = {
			here: (
				<>
					<p>{RIDE.twr.grew(from, formatMoney(worth), pct(returns.twr))}</p>
					<LineChart
						dates={dates}
						series={[{ key: "growth", name: RIDE.twr.chartName, tone: "you", values: d.growth, emphasis: true }]}
						labels={chartWords(RIDE.twr.chartSummary(from, formatDate(returns.window.to), formatMoney(worth)))}
						formatValue={(v) => formatMoney(v)}
						formatTick={(v) => formatMoney(v, { notation: "compact" })}
						formatDate={formatDate}
						height={150}
						hideLegend
					/>
					{timing && <p>{timing}</p>}
				</>
			),
		};
	}

	if (volatility !== null) {
		const best = d.bestDay;
		const worst = d.worstDay;
		out.volatility = {
			here: (
				<>
					<Lines
						lines={[
							...(d.typicalDay === null
								? []
								: [
										RIDE.volatility.day(
											formatPercent(d.typicalDay, { decimals: 2 }),
											d.typicalDayAmount === null ? null : formatMoney(d.typicalDayAmount),
										),
									]),
							...(d.typicalYear ? [RIDE.volatility.year(pct(d.typicalYear.low), pct(d.typicalYear.high))] : []),
							RIDE.volatility.count(d.days, d.upDays, d.downDays),
							...(best && worst
								? [
										RIDE.volatility.extremes(
											formatPercent(best.value, { decimals: 2, sign: "always" }),
											formatDate(best.date),
											formatPercent(worst.value, { decimals: 2 }),
											formatDate(worst.date),
										),
									]
								: []),
						]}
					/>
					<Months
						detail={d}
						emphasis="both"
						summary={RIDE.volatility.monthsSummary(
							monthOf(d.months[0]?.month ?? ""),
							monthOf(d.months.at(-1)?.month ?? ""),
							d.upMonths,
							d.downMonths,
						)}
					/>
					<p>{RIDE.volatility.months(d.upMonths, d.months.length)}</p>
				</>
			),
			parts: <Against you={volatility} detail={d} pick={(b) => b.volatility} format={pct} />,
		};
	}

	if (sharpe !== null && volatility !== null) {
		out.sharpe = {
			here: (
				<>
					<Lines
						lines={[
							...RIDE.sharpe.sum(pct(d.yearly), pct(d.safeRate), pct(d.excess), pct(volatility), formatRatio(sharpe)),
							RIDE.sharpe.scale,
							RIDE.sharpe.marketDays,
						]}
					/>
				</>
			),
			parts: <Against you={sharpe} detail={d} pick={(b) => b.sharpe} format={formatRatio} />,
		};
	}

	if (sortino !== null && d.downside !== null && volatility !== null) {
		const versus =
			sharpe === null || d.excess <= 0
				? null
				: sortino > sharpe
					? RIDE.sortino.moreUp(formatRatio(sortino), formatRatio(sharpe))
					: RIDE.sortino.moreDown(formatRatio(sortino), formatRatio(sharpe));
		out.sortino = {
			here: (
				<>
					<Lines
						lines={[
							...RIDE.sortino.sum(pct(d.downside), pct(volatility), pct(d.excess), formatRatio(sortino)),
							...(versus ? [versus] : []),
						]}
					/>
					<Months
						detail={d}
						emphasis="down"
						summary={RIDE.sortino.monthsSummary(d.downMonths, d.months.length)}
					/>
				</>
			),
			parts: <Against you={sortino} detail={d} pick={(b) => b.sortino} format={formatRatio} />,
		};
	}

	if (maxDrawdown !== null && d.fall) {
		const fall = pct(-Math.abs(maxDrawdown.fall));
		out.fall = {
			here: (
				<>
					<Lines
						lines={[
							RIDE.fall.path(
								formatDate(maxDrawdown.peak),
								formatDate(maxDrawdown.trough),
								// "fell 8.6%": the verb carries the sign.
								pct(Math.abs(maxDrawdown.fall)),
								formatMoney(100 * (1 - maxDrawdown.fall)),
							),
							RIDE.fall.onToday(formatMoney(d.fall.onToday)),
							d.fall.recovered
								? RIDE.fall.recovered(formatDate(d.fall.recovered))
								: RIDE.fall.notYet(pct(d.fall.belowNow)),
						]}
					/>
					<LineChart
						dates={dates}
						series={[{ key: "below", name: RIDE.fall.chartName, tone: "you", values: d.underwater, emphasis: true }]}
						labels={chartWords(RIDE.fall.chartSummary(fall, formatDate(maxDrawdown.trough)))}
						formatValue={(v) => pct(v)}
						// Steps of 2.5% keep their half: "−2.5%", not "−3%".
						formatTick={(v) => formatPercent(v, { decimals: Number.isInteger(Math.round(v * 1e6) / 1e4) ? 0 : 1 })}
						formatDate={formatDate}
						height={150}
						hideLegend
					/>
				</>
			),
			parts: (
				<Against
					you={maxDrawdown.fall}
					detail={d}
					pick={(b) => b.fall}
					format={(v) => pct(-Math.abs(v))}
				/>
			),
		};
	}
	return out;
};
