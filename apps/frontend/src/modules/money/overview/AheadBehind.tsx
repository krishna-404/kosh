import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Returns } from "@connected-repo/zod-schemas/kosh/money.zod";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import { useBaseline } from "../baseline.queries";
import { BaselinePicker } from "../components/BaselinePicker";
import { aheadSentence, sentenceText, standingOf } from "./overview.utils";

type Standing = ReturnType<typeof standingOf>;

/** Why a benchmark has no figure, in a few words. */
const whyNone = (s: Standing): string => {
	if (s.state !== "none") return "";
	if (s.why === "startsLater") return OVERVIEW.noFigureStartsLater(s.name, formatDate(s.from));
	return s.why === "loading" ? OVERVIEW.noFigureLoading(s.name) : OVERVIEW.noFigure(s.name);
};

/**
 * How far ahead of, or behind, the same money in each benchmark — drawn, in
 * its own card under the hero: one bar each from a centre line, right for
 * ahead and left for behind, with what that money would be worth; the
 * person's baseline first and in bold, the switch to choose it beside the
 * title. The words say it too (and are what a screen reader hears), so
 * nothing is told by colour alone.
 */
export const AheadBehind = ({ returns }: { returns: Returns }) => {
	const baseline = useBaseline();
	const rows = returns.benchmarks.map((benchmark) => ({
		benchmark,
		standing: standingOf(benchmark, returns.flags.pricesLoading),
	}));
	const widest = Math.max(
		0,
		...rows.map(({ standing }) => (standing.state === "ahead" || standing.state === "behind" ? standing.amount : 0)),
	);
	if (rows.length === 0) return null;
	return (
		<SectionCard
			title={
				<>
					{OVERVIEW.standing.title}
					<Explain {...INFO.sameMoney(baseline.words)} />
				</>
			}
			action={<BaselinePicker size="sm" />}
		>
			<Box
				component="ul"
				aria-label={sentenceText(aheadSentence(rows.map((r) => r.standing)))}
				sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: 1.5 }}
			>
				{rows.map(({ benchmark, standing }) => (
					<Box
						component="li"
						key={benchmark.slug}
						sx={{
							display: "grid",
							gridTemplateColumns: {
								xs: "minmax(72px, 112px) minmax(48px, 1fr) max-content",
								md: "minmax(120px, 180px) minmax(80px, 1fr) max-content",
							},
							alignItems: "center",
							columnGap: { xs: 1.5, md: 2.5 },
						}}
					>
						<Box sx={{ minWidth: 0 }}>
							<Typography
								variant="body2"
								noWrap
								sx={{ color: "text.primary", fontWeight: benchmark.slug === baseline.slug ? 700 : 500 }}
							>
								{benchmark.name}
							</Typography>
							{standing.state !== "none" && (
								<Typography variant="caption" component="div" noWrap>
									{MONEY.wouldBe} <Money value={benchmark.value} notation="compact" />
								</Typography>
							)}
						</Box>
						{standing.state === "none" ? (
							<Typography variant="caption" sx={{ gridColumn: "2 / -1" }}>
								{whyNone(standing)}
							</Typography>
						) : (
							<>
								<DivergingBar
									value={standing.state === "behind" ? -standing.amount : standing.amount}
									max={widest}
									sx={{ width: "100%" }}
								/>
								<Typography variant="body2" component="span" sx={{ textAlign: "right", whiteSpace: "nowrap" }}>
									{standing.state === "level" ? (
										OVERVIEW.standing.level
									) : (
										<>
											<Money
												value={standing.amount}
												notation="compact"
												tone={standing.state === "ahead" ? "pos" : "neg"}
												sx={{ fontWeight: 700 }}
											/>{" "}
											{standing.state === "ahead" ? MONEY.ahead : MONEY.behind}
										</>
									)}
								</Typography>
							</>
						)}
					</Box>
				))}
			</Box>
		</SectionCard>
	);
};
