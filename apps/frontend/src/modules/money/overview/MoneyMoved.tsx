import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { BalanceBars, type BalancePart } from "@connected-repo/ui-mui/kosh/BalanceBars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Link } from "@connected-repo/ui-mui/navigation/Link";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { INFO } from "@frontend/copy/info.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { Link as RouterLink } from "react-router";
import { Explain } from "../components/Explain";
import { type GainSource, moneyStory, roundsToZero } from "./overview.utils";

interface MoneyMovedProps {
	moved: Returns["moved"];
	/** The day the period starts — named when there was already money in by then. */
	from: string;
	/** Where every deposit and withdrawal is listed; null when the selection is not one account. */
	cashFlowsPath: string | null;
}

const W = OVERVIEW.moved;
const short = (amount: number) => formatMoney(amount, { notation: "compact" });
const exact = (amount: number) => formatMoney(amount);

/** The ⓘ beside each source of the gain. */
const SOURCE_INFO: Record<GainSource, { title: string; body: string }> = {
	priceGains: INFO.priceGains,
	dividends: INFO.dividends,
	interest: INFO.interest,
	fees: INFO.fees,
};

/**
 * "How the money moved", answered first: what the money made. Then two bars
 * on one scale — what went in, and what came of it (taken out, plus worth
 * today) — so the gain is simply how much longer the second bar is. Then
 * where the gain came from, in one line. Short forms on the card; the exact
 * rupees are on hover and in the ⓘ beside the answer.
 */
export const MoneyMoved = ({ moved, from, cashFlowsPath }: MoneyMovedProps) => {
	const story = moneyStory(moved);
	const link = cashFlowsPath && (
		<Link
			component={RouterLink}
			to={cashFlowsPath}
			variant="body2"
			sx={{
				// It wraps, not the card's title, on a phone.
				flex: "0 1 auto",
				maxWidth: "45%",
				textAlign: "right",
				display: "inline-flex",
				alignItems: "center",
				minHeight: 44,
				my: -1.5,
			}}
		>
			{W.seeCashFlows}
		</Link>
	);

	if (story.nothing)
		return (
			<SectionCard title={W.title} action={link}>
				<Typography color="text.secondary">{W.nothing}</Typography>
			</SectionCard>
		);

	const level = roundsToZero(story.made);
	const hasStart = !roundsToZero(story.start);
	const headline = level ? W.level : story.made > 0 ? W.made(short(story.made)) : W.lost(short(-story.made));

	const inParts: BalancePart[] = [
		...(hasStart
			? [
					{
						key: "start",
						label: W.start(formatDate(from)),
						value: story.start,
						figure: <Money value={story.start} notation="compact" />,
						tone: "start" as const,
					},
				]
			: []),
		{
			key: "putIn",
			label: W.putIn,
			value: story.putIn,
			figure: <Money value={story.putIn} notation="compact" />,
			tone: "in",
		},
	];
	const outParts: BalancePart[] = [
		...(roundsToZero(story.takenOut)
			? []
			: [
					{
						key: "takenOut",
						label: W.takenOut,
						value: story.takenOut,
						figure: <Money value={story.takenOut} notation="compact" />,
						tone: "back" as const,
						info: (
							<Explain
								title={INFO.takenOut.title}
								body={
									roundsToZero(story.dividendsToBank)
										? INFO.takenOut.body
										: INFO.takenOut.bodyDividends(exact(story.dividendsToBank))
								}
							/>
						),
					},
				]),
		{
			key: "today",
			label: W.today,
			value: story.today,
			figure: <Money value={story.today} notation="compact" />,
			tone: "today",
		},
	];

	return (
		<SectionCard title={W.title} action={link}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
				<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, rowGap: 0.25 }}>
					<Typography
						variant="h2"
						component="p"
						sx={(theme) => ({
							m: 0,
							color: level
								? theme.vars.palette.kosh.ink
								: story.made > 0
									? theme.vars.palette.kosh.pos
									: theme.vars.palette.kosh.neg,
						})}
					>
						{headline}
						<Explain
							title={INFO.made.title}
							ask={INFO.made.ask}
							body={INFO.made.body(
								W.sum(
									exact(story.today),
									exact(story.takenOut),
									exact(story.putIn),
									hasStart ? exact(story.start) : null,
									formatMoney(story.made),
								),
							)}
						/>
					</Typography>
					{hasStart && (
						<Typography variant="body2" component="span">
							{W.since(formatDate(from))}
						</Typography>
					)}
				</Box>

				<BalanceBars
					rows={[
						{
							label: hasStart ? W.startRow(formatDate(from)) : W.putInRow,
							total: <Money value={story.start + story.putIn} notation="compact" />,
							parts: inParts,
						},
						{
							label: W.backRow,
							total: <Money value={story.takenOut + story.today} notation="compact" />,
							parts: outParts,
						},
					]}
					difference={
						level
							? null
							: story.made > 0
								? { label: W.gained(`+${short(story.made)}`), tone: "pos" }
								: { label: W.short(`−${short(-story.made)}`), tone: "neg" }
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
					<Typography variant="overline" component="h3" sx={{ m: 0, width: { xs: "100%", sm: "auto" } }}>
						{W.madeOf}
					</Typography>
					{story.sources.map((source) => (
						<Box key={source.key} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
							<Typography variant="body2" component="span">
								{W.sources[source.key]}
							</Typography>
							<Explain title={W.sources[source.key]} body={SOURCE_INFO[source.key].body} />
							<Money
								value={source.amount}
								notation="compact"
								sign="always"
								tone={source.key === "fees" ? "neg" : "auto"}
								sx={{ fontWeight: 700, fontSize: "0.875rem" }}
							/>
						</Box>
					))}
				</Box>
			</Box>
		</SectionCard>
	);
};
