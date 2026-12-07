import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney, toNumber } from "@connected-repo/ui-mui/format/money";
import { BalanceBars, type BalanceDifference, type BalancePart, type BalanceRow } from "@connected-repo/ui-mui/kosh/BalanceBars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Link } from "@connected-repo/ui-mui/navigation/Link";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { baselineWords } from "@frontend/copy/baseline.copy";
import { INFO, type Note } from "@frontend/copy/info.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { PNL } from "@frontend/copy/pnl.copy";
import { benchmarkTone } from "@frontend/modules/account/account.utils";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import { Explain } from "../components/Explain";
import { type GainSource, hasFigure, moneyStory, roundsToZero, shortName } from "./overview.utils";

interface MoneyMovedProps {
	moved: Returns["moved"];
	/** The person's baseline (the server lists it first): its bar shows how far ahead or behind the money is. */
	baseline: Returns["benchmarks"][number] | undefined;
	/** The day the period starts — named when there was already money in by then. */
	from: string;
	/** Where every deposit and withdrawal is listed; null when the selection is not one account. */
	cashFlowsPath: string | null;
	/** Drawn as a section of the card that holds the chart, not as a card of its own. */
	inside?: boolean;
	/** The Profit and loss page for the same selection, linked after what the gain was made of. */
	pnlPath?: string;
}

const W = OVERVIEW.moved;
const short = (amount: number) => formatMoney(amount, { notation: "compact" });
const exact = (amount: number) => formatMoney(amount);

/** The ⓘ beside each source of the gain. */
const SOURCE_INFO: Record<GainSource, Note> = {
	priceGains: INFO.priceGains,
	dividends: INFO.dividends,
	interest: INFO.interest,
	fees: INFO.fees,
	fno: INFO.fnoCounted,
};

/**
 * The third bar: the same withdrawals, plus what the same money would be
 * worth in the baseline today — so the lead over it is how much longer the
 * second bar is. In the baseline's own chart colour.
 */
const versusRow = (
	baseline: Returns["benchmarks"][number],
	takenOut: number,
): { row: BalanceRow; difference: BalanceDifference | null } => {
	const worth = toNumber(baseline.value ?? 0);
	const ahead = toNumber(baseline.ahead ?? 0);
	const b = shortName(baseline);
	return {
		row: {
			label: (
				<>
					{W.versusRow(baseline.name)}
					<Explain {...INFO.sameMoney(baselineWords(baseline))} />
				</>
			),
			total: <Money value={takenOut + worth} notation="compact" />,
			parts: [
				...(roundsToZero(takenOut)
					? []
					: [
							{
								key: "takenOut",
								label: W.takenOut,
								value: takenOut,
								figure: <Money value={takenOut} notation="compact" />,
								tone: "back" as const,
								inLegend: false,
							},
						]),
				{
					key: "baseline",
					label: W.versusToday(baseline.name),
					value: worth,
					figure: <Money value={worth} notation="compact" />,
					tone: benchmarkTone(baseline.slug) === "gold" ? "gold" : "nifty",
				},
			],
		},
		difference: roundsToZero(ahead)
			? null
			: ahead > 0
				? { label: W.aheadOf(short(ahead), b), tone: "pos" }
				: { label: W.behindOf(short(-ahead), b), tone: "neg" },
	};
};

/**
 * "How the money moved", answered first: what the money made. Then bars on
 * one scale — what went in, what came of it (taken out, plus worth today),
 * and the same money in the person's baseline — so the gain is how much
 * longer the second bar is than the first, and the lead over the baseline
 * how much longer it is than the third. Then where the gain came from, in one line. Short forms on the card; the exact
 * rupees are on hover and in the ⓘ beside the answer.
 */
/** Its own card, or (`inside`) a section of the card that holds the chart. */
const Frame = ({ inside, link, children }: { inside: boolean; link: ReactNode; children: ReactNode }) =>
	inside ? (
		<Box component="section" sx={{ borderTop: 1, borderColor: "divider", pt: 2.5 }}>
			<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, mb: 1.5 }}>
				<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
					{W.title}
				</Typography>
				{link}
			</Box>
			{children}
		</Box>
	) : (
		<SectionCard title={W.title} action={link}>
			{children}
		</SectionCard>
	);

export const MoneyMoved = ({ moved, baseline, from, cashFlowsPath, inside = false, pnlPath }: MoneyMovedProps) => {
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
			<Frame inside={inside} link={link}>
				<Typography color="text.secondary">{W.nothing}</Typography>
			</Frame>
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
		...(roundsToZero(story.fromFno)
			? []
			: [
					{
						key: "fromFno",
						label: W.fromFno,
						value: story.fromFno,
						figure: <Money value={story.fromFno} notation="compact" />,
						tone: "in" as const,
						info: <Explain {...INFO.fnoApart} />,
					},
				]),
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
										? INFO.takenOut.bodyNoDividends
										: INFO.takenOut.bodyDividends(exact(story.dividendsToBank))
								}
							/>
						),
					},
				]),
		...(roundsToZero(story.toFno)
			? []
			: [
					{
						key: "toFno",
						label: W.toFno,
						value: story.toFno,
						figure: <Money value={story.toFno} notation="compact" />,
						tone: "back" as const,
						info: <Explain {...INFO.fnoApart} />,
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

	const versus = baseline && hasFigure(baseline) ? versusRow(baseline, story.takenOut) : undefined;

	return (
		<Frame inside={inside} link={link}>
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
							{...INFO.made}
							here={W.sum(
								exact(story.today),
								exact(story.takenOut + story.toFno),
								exact(story.putIn + story.fromFno),
								hasStart ? exact(story.start) : null,
								formatMoney(story.made),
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
							total: <Money value={story.start + story.putIn + story.fromFno} notation="compact" />,
							parts: inParts,
						},
						{
							label: W.backRow,
							total: <Money value={story.takenOut + story.toFno + story.today} notation="compact" />,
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
					versus={versus}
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
							<Explain {...SOURCE_INFO[source.key]} title={W.sources[source.key]} />
							<Money
								value={source.amount}
								notation="compact"
								sign="always"
								tone={source.key === "fees" ? "neg" : "auto"}
								sx={{ fontWeight: 700, fontSize: "0.875rem" }}
							/>
						</Box>
					))}
					{pnlPath && (
						<Link
							component={RouterLink}
							to={pnlPath}
							variant="body2"
							sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, my: -1, ml: { sm: "auto" } }}
						>
							{PNL.seeWhere}
						</Link>
					)}
				</Box>
			</Box>
		</Frame>
	);
};
