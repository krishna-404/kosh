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
import { leanOf } from "./sold.utils";

const short = (amount: number): string => formatMoney(amount, { notation: "compact" });

/**
 * The first question about the sales: before you sold, did the shares beat
 * the baseline? The shares they took, from the days they were bought to the
 * days they were sold, against the same money in the person's baseline. Both bars count the dividends the shares were
 * paid, so the gap between them is the shares' lead alone.
 */
export const SoldHeldCard = ({ held }: { held: Sold["total"]["held"] }) => {
	const baseline = useBaseline();
	const b = baseline.short;
	const compared = held.ahead + held.behind > 0;
	const lead = Number(held.vsBaseline);
	const lean = leanOf(lead);
	const amount = short(Math.abs(lead));
	const dividends = Number(held.dividends);
	const note = INFO.soldWhileHeld(baseline.words);
	const headline = lean === "up" ? SOLD.held.ahead(amount) : lean === "down" ? SOLD.held.behind(amount) : SOLD.held.level;

	return (
		<SectionCard title={SOLD.held.title(b)}>
			{!compared ? (
				<Typography variant="body2">{SOLD.held.none(b)}</Typography>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
					<Headline
						lean={lean}
						info={
							<Explain
								{...note}
								here={note.hereFor(
									formatMoney(held.boughtFor),
									formatMoney(held.soldFor),
									dividends >= 0.5 ? formatMoney(dividends) : null,
									formatMoney(held.sameInBaseline),
									SOLD.held.verdict(lean === "level" ? 0 : lead, formatMoney(Math.abs(lead)), baseline.words.mid),
								)}
							/>
						}
					>
						{headline}
					</Headline>
					<SameStartBars
						from={SOLD.held.from(short(Number(held.boughtFor)))}
						rows={[
							{
								label: dividends >= 0.5 ? SOLD.held.sharesWithDividends : SOLD.held.shares,
								amount: Number(held.soldFor) + dividends,
								change: held.change,
								color: "accent",
								emphasis: true,
							},
							{
								label: SOLD.held.sameIn(baseline.name),
								amount: Number(held.sameInBaseline) + dividends,
								change: held.baselineChange,
								color: benchmarkTone(baseline.slug),
							},
						]}
					/>
					<Counts>
						<Count tone="pos" words={SOLD.held.aheadCount(held.ahead)} />
						<Count tone="neg" words={SOLD.held.behindCount(held.behind)} />
					</Counts>
				</Box>
			)}
			{compared && held.unknown > 0 && <LeftOut>{SOLD.held.unknown(held.unknown, b)}</LeftOut>}
		</SectionCard>
	);
};
