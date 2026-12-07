import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { CompareBar } from "@connected-repo/ui-mui/kosh/Bars";
import { IconTrend } from "@connected-repo/ui-mui/kosh/icons";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { SCRIPT } from "@frontend/copy/holdings.copy";
import { benchmarkTone } from "@frontend/modules/account/account.utils";
import type { ReactNode } from "react";
import { useBaseline } from "../baseline.queries";
import { baselineReturnOf, isChange, returnOf } from "./holdings.utils";

interface SameMoneyCardProps {
	holding: Holding;
	/** Since when its figures are ("since 7 Dec 2025"); null over all its history. */
	when: string | null;
	/** The days were picked on a chart and may end before today: the bars are then that day's worth. */
	picked: boolean;
}

/** A value and its return beside it, the same width on every row so the bars share one scale. */
const Figure = ({ value, rate, unit, strong }: { value: string; rate: number | null; unit: string; strong?: boolean }) => (
	<Box
		component="span"
		sx={{
			display: "inline-grid",
			gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "112px 98px" },
			width: { xs: 100, sm: "auto" },
			columnGap: 1.5,
			justifyItems: "end",
			fontWeight: strong ? 700 : 500,
		}}
	>
		<Money value={value} />
		<Box component="span" sx={{ fontSize: { xs: "0.75rem", sm: "inherit" }, whiteSpace: "nowrap" }}>
			<Percent value={rate} />
			{rate !== null && ` ${unit}`}
		</Box>
	</Box>
);

/**
 * The script against the same money put in the baseline over the period: what each would
 * be worth at its end, each one's return (a year, or over a short period in total), and the gap in rupees in a
 * sentence. A script that is sold out has no value to draw, so there the
 * two returns stand side by side instead of bars.
 */
export const SameMoneyCard = ({ holding, when, picked }: SameMoneyCardProps) => {
	const baseline = useBaseline();
	const b = baseline.short;
	const { benchmarkValue, effect } = holding;
	const compared = benchmarkValue !== null && effect !== null;
	// What it was worth when the days end: today's value, or for days picked the baseline's plus the gap.
	const value = picked && compared ? (Number(benchmarkValue) + Number(effect)).toFixed(2) : holding.value;
	const unit = isChange(holding) ? SCRIPT.inTotal(null) : SCRIPT.aYear;
	const ahead = compared && Number(effect) >= 0;
	const gap = compared ? formatMoney(Math.abs(Number(effect))) : "";
	const longest = Math.max(Number(value), Number(benchmarkValue ?? 0), 0);
	const share = (amount: string) => (longest > 0 ? Math.max(0, Number(amount)) / longest : 0);

	let sentence: ReactNode = null;
	if (compared && holding.sold)
		sentence = ahead ? (
			<>
				{SCRIPT.soldAhead.before}
				<b>{SCRIPT.soldAhead.ahead(gap, b)}</b>.
			</>
		) : (
			<>
				{SCRIPT.soldBehind.before(b)}
				<b>{SCRIPT.soldBehind.more(gap)}</b>.
			</>
		);
	else if (compared)
		sentence = ahead ? (
			<>
				{SCRIPT.aheadOf.before}
				<b>{SCRIPT.aheadOf.ahead(gap, b)}</b>
				{SCRIPT.aheadOf.after(formatMoney(benchmarkValue))}
			</>
		) : (
			<>
				{SCRIPT.stillWouldBe.before(b)}
				<b>{formatMoney(benchmarkValue)}</b>
				{" — "}
				<b>{SCRIPT.stillWouldBe.more(gap)}</b>.
			</>
		);

	return (
		<SectionCard>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
				<Box>
					<Typography variant="eyebrow" component="div">
						{SCRIPT.sameMoneyEyebrow}
					</Typography>
					<Typography variant="h2" sx={{ mt: 0.5 }}>
						{SCRIPT.sameMoneyTitle(b)}
					</Typography>
					<Typography variant="body2" sx={{ mt: 0.5, color: "text.secondary" }}>
						{when === null ? SCRIPT.sameMoneyBody : SCRIPT.sameMoneyBodySince(when)}
					</Typography>
				</Box>

				{!compared ? (
					<Banner>{SCRIPT.notCompared(b)}</Banner>
				) : (
					<>
						{holding.sold ? (
							<Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 2 }}>
								<Stat label={SCRIPT.thisScript} value={<Percent value={returnOf(holding)} />} hint={unit} />
								<Stat label={baseline.name} value={<Percent value={baselineReturnOf(holding)} />} hint={unit} />
							</Box>
						) : (
							<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
								<CompareBar
									label={SCRIPT.thisScript}
									value={share(value)}
									figure={<Figure value={value} rate={returnOf(holding)} unit={unit} strong />}
									emphasis
								/>
								<CompareBar
									label={baseline.name}
									value={share(benchmarkValue)}
									figure={<Figure value={benchmarkValue} rate={baselineReturnOf(holding)} unit={unit} />}
									color={benchmarkTone(baseline.slug)}
								/>
							</Box>
						)}
						<Banner calm tone={ahead ? "good" : "bad"} icon={ahead ? <IconTrend fontSize="inherit" /> : undefined}>
							{sentence}
						</Banner>
					</>
				)}
			</Box>
		</SectionCard>
	);
};
