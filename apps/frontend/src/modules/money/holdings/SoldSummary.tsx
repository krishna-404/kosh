import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { BalanceBars, type BalancePart } from "@connected-repo/ui-mui/kosh/BalanceBars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Sold } from "@connected-repo/zod-schemas/kosh/sold.zod";
import { INFO } from "@frontend/copy/info.copy";
import { SOLD } from "@frontend/copy/sold.copy";
import { Explain } from "../components/Explain";
import { verdictOf } from "./sold.utils";

const short = (amount: number): string => formatMoney(amount, { notation: "compact" });

/**
 * The net of every sale: what the sales brought in, against what the same
 * shares would come to kept — worth today, plus the dividends since. The
 * answer first ("Selling has cost you ₹2,000"), then the two bars on one
 * scale, then how many scripts went each way.
 */
export const SoldSummary = ({ total }: { total: Sold["total"] }) => {
	const soldFor = Number(total.soldFor);
	const worth = Number(total.worthToday);
	const dividends = Number(total.dividends);
	const kept = worth + dividends;
	const result = Number(total.result);
	const verdict = verdictOf(result);
	const priced = total.saved + total.cost > 0;
	const amount = short(Math.abs(result));
	const headline = verdict === "saved" ? SOLD.saved(amount) : verdict === "cost" ? SOLD.cost(amount) : SOLD.level;

	const keptParts: BalancePart[] = [
		{
			key: "worth",
			label: SOLD.worthPart,
			value: worth,
			figure: <Money value={worth} notation="compact" />,
			tone: "today",
		},
		...(dividends >= 0.5
			? [
					{
						key: "dividends",
						label: SOLD.dividendsPart,
						value: dividends,
						figure: <Money value={dividends} notation="compact" />,
						tone: "back" as const,
					},
				]
			: []),
	];

	return (
		<SectionCard title={SOLD.title}>
			{!priced ? (
				<Typography variant="body2">{SOLD.nonePriced}</Typography>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
					<Typography
						variant="h2"
						component="p"
						sx={(theme) => ({
							m: 0,
							color:
								verdict === "saved"
									? theme.vars.palette.kosh.pos
									: verdict === "cost"
										? theme.vars.palette.kosh.neg
										: theme.vars.palette.kosh.ink,
						})}
					>
						{headline}
						<Explain
							{...INFO.keptInstead}
							here={INFO.keptInstead.hereFor(
								formatMoney(soldFor),
								formatMoney(worth),
								formatMoney(dividends),
								formatMoney(kept),
								SOLD.verdict(verdict === "level" ? 0 : result, formatMoney(Math.abs(result))),
							)}
						/>
					</Typography>

					<BalanceBars
						rows={[
							{
								label: SOLD.soldRow,
								total: <Money value={soldFor} notation="compact" />,
								parts: [
									{
										key: "sold",
										label: SOLD.soldPart,
										value: soldFor,
										figure: <Money value={soldFor} notation="compact" />,
										tone: "in",
									},
								],
							},
							{ label: SOLD.keptRow, total: <Money value={kept} notation="compact" />, parts: keptParts },
						]}
						difference={
							verdict === "level"
								? null
								: verdict === "cost"
									? { label: SOLD.keptMore(`+${amount}`), tone: "neg" }
									: { label: SOLD.keptLess(`−${amount}`), tone: "pos" }
						}
					/>

					<Box
						sx={(theme) => ({
							display: "flex",
							flexWrap: "wrap",
							alignItems: "center",
							columnGap: 2.5,
							rowGap: 1,
							pt: 1.5,
							borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
						})}
					>
						<Count tone="pos" words={SOLD.soldWell(total.saved)} />
						<Count tone="neg" words={SOLD.soldTooSoon(total.cost)} />
					</Box>
				</Box>
			)}
			{total.unpriced > 0 && (
				<Typography variant="caption" component="p" sx={{ m: 0, mt: 1.5, color: "text.secondary" }}>
					{SOLD.unpriced(total.unpriced)}
				</Typography>
			)}
		</SectionCard>
	);
};

/** "3 scripts sold well", after a dot in the colour of that side. */
const Count = ({ tone, words }: { tone: "pos" | "neg"; words: string }) => (
	<Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
		<Box
			aria-hidden
			sx={(theme) => ({
				width: 10,
				height: 10,
				borderRadius: "50%",
				bgcolor: tone === "pos" ? theme.vars.palette.kosh.pos : theme.vars.palette.kosh.neg,
			})}
		/>
		<Typography variant="body2" component="span" sx={{ color: "text.primary", fontWeight: 600 }}>
			{words}
		</Typography>
	</Box>
);
