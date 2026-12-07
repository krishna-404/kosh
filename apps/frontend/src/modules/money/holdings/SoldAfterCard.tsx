import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { INFO } from "@frontend/copy/info.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { benchmarkTone } from "@frontend/modules/account/account.utils";
import { useBaseline } from "../baseline.queries";
import { Explain } from "../components/Explain";
import { Count, Counts, Headline, LeftOut, SameStartBars } from "./SoldCardParts";
import { inkOf, leanOf } from "./sold.utils";

const short = (amount: number): string => formatMoney(amount, { notation: "compact" });

/**
 * The second judgement of the sales, kept apart from the first: from each
 * sale to today, what its money went into (the same person's later buys,
 * and cash no buy used) against the same shares kept instead. Then the
 * same, had the money gone into the baseline.
 */
export const SoldAfterCard = ({ after }: { after: Sold["total"]["after"] }) => {
	const baseline = useBaseline();
	const b = baseline.short;
	const priced = after.paidOff + after.tooSoon > 0;
	const result = Number(after.result);
	const lean = leanOf(result);
	const amount = short(Math.abs(result));
	const headline = lean === "up" ? SOLD.after.paidOff(amount) : lean === "down" ? SOLD.after.cost(amount) : SOLD.after.level;
	const lead = after.vsBaseline === null ? null : Number(after.vsBaseline);
	const baselineLean = leanOf(lead);
	const idle = Number(after.idle);
	const note = INFO.soldAfter(baseline.words);

	return (
		<SectionCard title={SOLD.after.title}>
			{!priced ? (
				<Typography variant="body2">{SOLD.after.none}</Typography>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
					<Box>
						<Headline
							lean={lean}
							info={
								<Explain
									{...note}
									here={note.hereFor({
										soldFor: formatMoney(after.soldFor),
										bought: formatMoney(after.bought),
										idle: idle >= 0.5 ? formatMoney(idle) : null,
										instead: formatMoney(after.instead),
										kept: formatMoney(after.kept),
										verdict: SOLD.after.verdict(lean === "level" ? 0 : result, formatMoney(Math.abs(result))),
										inBaseline: after.inBaseline === null ? null : formatMoney(after.inBaseline),
										baselineVerdict: SOLD.after.baselineVerdict(
											baselineLean === "level" ? 0 : (lead ?? 0),
											formatMoney(Math.abs(lead ?? 0)),
										),
									})}
								/>
							}
						>
							{headline}
						</Headline>
						{lead !== null && (
							<Typography variant="body2" component="p" sx={{ m: 0, mt: 0.75, color: "text.secondary" }}>
								{SOLD.after.baseline.before(b)}
								<Box
									component="b"
									sx={(theme) => ({ color: theme.vars.palette.kosh[inkOf(baselineLean)] })}
								>
									{baselineLean === "up"
										? SOLD.after.baseline.paidOff(short(Math.abs(lead)))
										: baselineLean === "down"
											? SOLD.after.baseline.cost(short(Math.abs(lead)))
											: SOLD.after.baseline.level}
								</Box>
								.
							</Typography>
						)}
					</Box>
					<SameStartBars
						from={SOLD.after.from(short(Number(after.soldFor)))}
						rows={[
							{
								label: SOLD.after.instead,
								amount: Number(after.instead),
								change: after.insteadChange,
								color: "accent",
								emphasis: true,
							},
							...(after.inBaseline === null
								? []
								: [
										{
											label: SOLD.after.sameIn(baseline.name),
											amount: Number(after.inBaseline),
											change: after.baselineChange,
											color: benchmarkTone(baseline.slug),
										},
									]),
							{ label: SOLD.after.kept, amount: Number(after.kept), change: after.keptChange, color: "alt" },
						]}
					/>
					{idle >= 0.5 && (
						<Typography variant="caption" component="p" sx={{ m: 0, mt: -1, color: "text.secondary" }}>
							{SOLD.after.idle(short(idle))}
						</Typography>
					)}
					<Counts>
						<Count tone="pos" words={SOLD.after.paidOffCount(after.paidOff)} />
						<Count tone="neg" words={SOLD.after.tooSoonCount(after.tooSoon)} />
					</Counts>
				</Box>
			)}
			{after.unpriced > 0 && <LeftOut>{SOLD.after.unpriced(after.unpriced)}</LeftOut>}
		</SectionCard>
	);
};
