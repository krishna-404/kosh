import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { INFO } from "@frontend/copy/info.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { benchmarkTone } from "@frontend/modules/account/account.utils";
import { useBaseline } from "../baseline.queries";
import { Explain } from "../components/Explain";
import { Count, Counts, Headline, LeftOut, SameStartBars } from "./SoldCardParts";
import { keptLean } from "./sold.utils";

const short = (amount: number): string => formatMoney(amount, { notation: "compact" });

/**
 * The third question about the sales: was selling right? The shares, had
 * they been kept from each sale to today, against what the money did in the
 * portfolio over the same days (its time-weighted return) and in the
 * baseline. Behind the portfolio kept means selling was right, so that is
 * the good news.
 */
export const SoldKeptCard = ({ kept }: { kept: Sold["total"]["ifKept"] }) => {
	const baseline = useBaseline();
	const compared = kept.right + kept.wrong > 0;
	// Judged by the changes: the kept shares' against the portfolio's, in points.
	// Up is good news: kept, the shares would have done worse than the portfolio.
	const lean = keptLean(kept.gap);
	const points = formatPercent(Math.abs(kept.gap ?? 0), { suffix: " pts" });
	const rupees = Number(kept.vsPortfolio);
	const note = INFO.soldIfKept(baseline.words);
	const headline = lean === "up" ? SOLD.kept.right(points) : lean === "down" ? SOLD.kept.wrong(points) : SOLD.kept.level;

	return (
		<SectionCard title={SOLD.kept.title}>
			{!compared ? (
				<Typography variant="body2">{SOLD.kept.none}</Typography>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
					<Headline
						lean={lean}
						info={
							<Explain
								{...note}
								here={note.hereFor(
									formatMoney(kept.soldFor),
									formatMoney(kept.kept),
									formatMoney(kept.inPortfolio),
									SOLD.kept.verdict(kept.gap ?? 0, formatMoney(Math.abs(rupees))),
								)}
							/>
						}
					>
						{headline}
					</Headline>
					<SameStartBars
						from={SOLD.kept.from(short(Number(kept.soldFor)), formatDate(kept.today))}
						rows={[
							{
								label: SOLD.kept.shares,
								amount: Number(kept.kept),
								change: kept.keptChange,
								color: "accent",
								emphasis: true,
							},
							{
								label: SOLD.kept.portfolio,
								amount: Number(kept.inPortfolio),
								change: kept.portfolioChange,
								color: "sun",
							},
							...(kept.inBaseline === null
								? []
								: [
										{
											label: SOLD.kept.sameIn(baseline.name),
											amount: Number(kept.inBaseline),
											change: kept.baselineChange,
											color: benchmarkTone(baseline.slug),
										},
									]),
						]}
					/>
					<Counts>
						<Count tone="pos" words={SOLD.kept.rightCount(kept.right)} />
						<Count tone="neg" words={SOLD.kept.wrongCount(kept.wrong)} />
					</Counts>
				</Box>
			)}
			{compared && kept.unknown > 0 && <LeftOut>{SOLD.kept.unknown(kept.unknown)}</LeftOut>}
		</SectionCard>
	);
};
