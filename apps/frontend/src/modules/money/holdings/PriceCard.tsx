import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { type ChartPins, LineChart } from "@connected-repo/ui-mui/kosh/LineChart";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import type { Script, ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { SCRIPT } from "@frontend/copy/holdings.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { benchmarkTone } from "@frontend/modules/account/account.utils";
import { useBaseline } from "../baseline.queries";
import { priceWords } from "./holdings.utils";
import { fromSamePrice, pricePins } from "./price_pins.utils";

interface PriceCardProps {
	name: string;
	chart: Script["chart"];
	/** Everything that happened to it: its buys, adds, sales and actions become pins. */
	history: readonly ShareEvent[];
	/** Since when the chart runs ("since 7 Dec 2025"); null from the first buy. */
	when: string | null;
}

/** A change in words: "up 12.0%", "down 3.1%", "level". */
const moveWords = (change: number): string => {
	const pct = formatPercent(Math.abs(change));
	return Math.abs(change) < 0.0005 ? SCRIPT.level : change > 0 ? SCRIPT.upBy(pct) : SCRIPT.downBy(pct);
};

/**
 * The script's closing price over the header's period (or since it was first
 * bought), beside the main baseline started at the same price, with a pin on
 * each day it was bought, added to or sold, and each split or bonus.
 */
export const PriceCard = ({ name, chart, history, when }: PriceCardProps) => {
	const baseline = useBaseline();
	const first = chart.closes[0];
	const last = chart.closes[chart.closes.length - 1];
	const from = chart.dates[0];
	const to = chart.dates[chart.dates.length - 1];
	const drawable = first !== undefined && last !== undefined && from !== undefined && to !== undefined;
	if (!drawable)
		return (
			<SectionCard title={SCRIPT.priceTitle}>
				<Typography variant="body2" sx={{ color: "text.secondary" }}>
					{SCRIPT.noPrices}
				</Typography>
			</SectionCard>
		);

	const items = pricePins(history, from, to);
	const linesOn = new Map(items.map((pin) => [pin.date, pin.lines.join("; ")]));
	const pins: ChartPins = {
		items,
		describe: (pin) => linesOn.get(pin.date) ?? "",
		heading: SCRIPT.pricePins,
		more: SCRIPT.pricePinsMore,
	};
	const same = fromSamePrice(chart.closes, chart.baseline);
	const start = same.findIndex((v) => v !== null);
	const end = same.at(-1);
	// A split or bonus inside the days moves the price but not its worth: the two changes would not compare.
	const reshaped = items.some((pin) => pin.event);
	const against =
		start !== -1 && end != null && !reshaped
			? SCRIPT.priceAgainst(
					moveWords(last / (chart.closes[start] as number) - 1),
					baseline.name,
					moveWords(end / (same[start] as number) - 1),
				)
			: null;

	return (
		<SectionCard title={SCRIPT.priceTitle} subtitle={when === null ? SCRIPT.priceBody : SCRIPT.priceBodySince(when)}>
			<LineChart
				dates={chart.dates}
				series={[
					{ key: "price", name: SCRIPT.priceSeries, tone: "you", emphasis: true, values: chart.closes },
					...(start === -1
						? []
						: [
								{
									key: "baseline",
									name: SCRIPT.priceBaseline(baseline.name),
									tone: benchmarkTone(baseline.slug),
									values: same,
								},
							]),
				]}
				labels={{
					summary: SCRIPT.priceSummary(name, formatDate(from), formatDate(to), priceWords(first), priceWords(last)),
					showTable: MONEY.chartShowTable,
					hideTable: MONEY.chartHideTable,
					date: MONEY.chartDate,
				}}
				pins={items.length > 0 ? pins : undefined}
				formatValue={priceWords}
				formatTick={priceWords}
				formatDate={formatDate}
				// The chart's read-aloud line is placed against its nearest positioned box; without
				// one here it is sized against the page and makes the page scroll sideways.
				sx={{ position: "relative" }}
			/>
			{against && (
				<Typography variant="caption" component="p" sx={{ m: 0, mt: 1, color: "text.secondary" }}>
					{against}
				</Typography>
			)}
		</SectionCard>
	);
};
