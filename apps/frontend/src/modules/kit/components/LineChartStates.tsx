import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { type ChartPin, type ChartPins, LineChart } from "@connected-repo/ui-mui/kosh/LineChart";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { MONEY } from "@frontend/copy/money.copy";
import { useState } from "react";

/**
 * The value chart's newer states for the gallery: a short window drawn a
 * point a day, pins where money went in or out (one, several on a day, a
 * crowded week grouped into one pin, a day with no money moved as a
 * diamond), and a period picked on the chart.
 */

// Three months, a point a day, with money put in and taken out along the way.
const SAMPLE = (() => {
	const pins: ChartPin[] = [
		{ date: "2026-09-01", amount: 500_000, count: 1 },
		{ date: "2026-09-15", amount: 50_000, count: 1 },
		{ date: "2026-10-01", amount: 30_000, count: 3 },
		// A crowded week: too close to tell apart at this width, so one pin lists them.
		{ date: "2026-10-19", amount: 10_000, count: 1 },
		{ date: "2026-10-20", amount: -5_000, count: 1 },
		{ date: "2026-10-21", amount: 10_000, count: 1 },
		{ date: "2026-10-22", amount: 10_000, count: 1 },
		{ date: "2026-11-10", amount: -80_000, count: 1 },
		// No money moved: a bonus, drawn as a diamond.
		{ date: "2026-11-24", amount: 0, count: 1, event: true },
	];
	const added = new Map(pins.map((pin) => [pin.date, pin.amount]));
	const dates: string[] = [];
	const you: number[] = [];
	const nifty: number[] = [];
	let a = 0;
	let n = 0;
	for (let day = 0; day < 92; day++) {
		const date = new Date(Date.UTC(2026, 8, 1 + day)).toISOString().slice(0, 10);
		const wave = Math.sin(day / 6);
		const put = added.get(date) ?? 0;
		a = (a + put) * (1.0009 + wave * 0.004);
		n = (n + put) * (1.0006 + wave * 0.006);
		dates.push(date);
		you.push(Math.round(a));
		nifty.push(Math.round(n));
	}
	return { dates, you, nifty, pins };
})();

const pins: ChartPins = {
	items: SAMPLE.pins,
	describe: (pin) =>
		pin.event ? "A 1:1 bonus" : MONEY.chartPin(formatMoney(Math.abs(pin.amount)), pin.amount > 0, pin.count),
	heading: MONEY.chartPins,
	more: MONEY.chartPinsMore,
};

const Chart = ({ onSelectRange }: { onSelectRange?: (from: string, to: string) => void }) => (
	<LineChart
		dates={SAMPLE.dates}
		series={[
			{ key: "you", name: "This account", tone: "you", emphasis: true, values: SAMPLE.you },
			{ key: "nifty", name: "NIFTY 50 index", tone: "nifty", values: SAMPLE.nifty },
		]}
		labels={{
			summary: "Value over three months: this account ends above NIFTY 50.",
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
);

export const LineChartStates = () => {
	const [picked, setPicked] = useState<{ from: string; to: string } | null>(null);
	return (
		<>
			<SectionCard title="Value over time · a point a day, with pins">
				<Chart />
			</SectionCard>
			<SectionCard title="Value over time · pick a period">
				<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
					<Chart onSelectRange={(from, to) => setPicked({ from, to })} />
					<Typography variant="caption" aria-live="polite">
						{picked
							? `Picked: ${MONEY.chartRange(formatDate(picked.from), formatDate(picked.to))}`
							: "Drag across the chart, or press Enter on two days."}
					</Typography>
				</Box>
			</SectionCard>
		</>
	);
};
