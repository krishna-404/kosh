import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { INFO } from "@frontend/copy/info.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { Explain } from "../components/Explain";
import { Count, Counts, Headline, LeftOut, Pair } from "./SoldCardParts";
import { leanOf } from "./sold.utils";

const short = (amount: number): string => formatMoney(amount, { notation: "compact" });

/**
 * The second judgement of the sales, kept apart from the first: from each
 * sale to today, the money from it grown as the whole portfolio grew,
 * against the same shares kept instead (worth today, plus the dividends
 * since). The portfolio ahead means selling paid off.
 */
export const SoldAfterCard = ({ after }: { after: Sold["total"]["after"] }) => {
	const priced = after.paidOff + after.tooSoon > 0;
	const result = Number(after.result);
	const lean = leanOf(result);
	const amount = short(Math.abs(result));
	const headline = lean === "up" ? SOLD.after.paidOff(amount) : lean === "down" ? SOLD.after.cost(amount) : SOLD.after.level;

	return (
		<SectionCard title={SOLD.after.title}>
			{!priced ? (
				<Typography variant="body2">{SOLD.after.none}</Typography>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
					<Headline
						lean={lean}
						info={
							<Explain
								{...INFO.soldAfter}
								here={INFO.soldAfter.hereFor(
									formatMoney(after.soldFor),
									after.portfolioChange === null ? "—" : formatPercent(after.portfolioChange, { sign: "always" }),
									formatMoney(after.inPortfolio),
									formatMoney(after.kept),
									SOLD.after.verdict(lean === "level" ? 0 : result, formatMoney(Math.abs(result))),
								)}
							/>
						}
					>
						{headline}
					</Headline>
					<Pair
						from={SOLD.after.from(short(Number(after.soldFor)))}
						rows={[
							{
								label: SOLD.after.portfolio,
								amount: Number(after.inPortfolio),
								change: after.portfolioChange,
								color: "accent",
								emphasis: true,
							},
							{ label: SOLD.after.kept, amount: Number(after.kept), change: after.keptChange, color: "alt" },
						]}
					/>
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
