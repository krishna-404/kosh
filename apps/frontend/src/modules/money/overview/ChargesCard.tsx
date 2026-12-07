import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { SplitBar } from "@connected-repo/ui-mui/kosh/SplitBar";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Charges } from "@connected-repo/zod-schemas/kosh/charges.zod";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import { useState } from "react";
import { Explain } from "../components/Explain";
import { ChargesBreakdown } from "./ChargesBreakdown";
import { CUT_COLOR, LAW_COLOR, splitCharges } from "./charges.utils";
import { staleSx } from "./overview.utils";

interface ChargesCardProps {
	charges: Charges | undefined;
	isPending: boolean;
	/** What to say when the charges could not be loaded; null when they were. */
	failed: string | null;
	onRetry: () => void;
	/** These are still the figures of the selection being left. */
	stale: boolean;
	/** The scope and period, carried onto a share's page. */
	search: string;
}

const WORDS = OVERVIEW.charges;

/** "≈ ₹917" when some of it was worked out from the rates. */
const Figure = ({ value, worked }: { value: number | string; worked: boolean }) => (
	<>
		{worked && "≈ "}
		<Money value={value} />
	</>
);

/**
 * "What trading cost", kept to what a person can act on: the total against
 * what was traded, one bar of what is set by law (taxes, the exchange's and
 * SEBI's fees) against what is theirs to cut, and each charge they could cut
 * with one honest line on how. Every kind, financial year and share is one
 * press away, in "See every charge". Whole rupees: paise are noise here.
 */
export const ChargesCard = ({ charges, isPending, failed, onRetry, stale, search }: ChargesCardProps) => {
	const [everyOpen, setEveryOpen] = useState(false);
	if (failed)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={onRetry}>
						{MONEY.retry}
					</Button>
				}
			>
				{failed}
			</Banner>
		);
	if (isPending || !charges)
		return (
			<SectionCard title={WORDS.title}>
				<Skeleton variant="rounded" height={140} />
			</SectionCard>
		);
	// Nothing was charged in this period: "How the money moved" already says ₹0.
	if (charges.kinds.length === 0) return null;

	const traded = Number(charges.traded);
	const subtitle =
		traded > 0
			? WORDS.onTraded(
					formatMoney(charges.total),
					formatMoney(charges.traded, { notation: "compact" }),
					formatPercent(Number(charges.total) / traded, { decimals: 2 }),
				)
			: WORDS.total(formatMoney(charges.total));
	const { law, cut } = splitCharges(charges.kinds);
	const anyWorked = law.worked || cut.worked;

	return (
		<SectionCard title={WORDS.title} subtitle={subtitle}>
			<Box aria-busy={stale} sx={[{ display: "flex", flexDirection: "column", gap: 2.5 }, staleSx(stale)]}>
				<SplitBar
					parts={[
						{
							key: "law",
							label: WORDS.lawTitle,
							value: law.total,
							figure: <Figure value={law.total} worked={law.worked} />,
							color: LAW_COLOR,
							note: WORDS.lawNote,
						},
						{
							key: "cut",
							label: WORDS.cutTitle,
							value: cut.total,
							figure: <Figure value={cut.total} worked={cut.worked} />,
							color: CUT_COLOR,
							note: WORDS.cutNote,
						},
					]}
				/>
				{cut.kinds.length > 0 ? (
					<Box
						component="ul"
						sx={{
							listStyle: "none",
							m: 0,
							p: 0,
							display: "grid",
							gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
							gap: 1.5,
						}}
					>
						{cut.kinds.map((k) => (
							<Box
								component="li"
								key={k.kind}
								sx={(theme) => ({
									display: "flex",
									flexDirection: "column",
									gap: 0.5,
									p: 1.75,
									borderRadius: 2,
									bgcolor: theme.vars.palette.kosh.surface2,
								})}
							>
								<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
									<Typography
										variant="body2"
										component="h3"
										sx={{ m: 0, fontWeight: 700, color: "text.primary", display: "flex", alignItems: "center" }}
									>
										{WORDS.kinds[k.kind]}
										<Explain {...INFO.charges[k.kind]} />
									</Typography>
									<Typography variant="body2" component="span" sx={{ fontWeight: 700, color: "text.primary" }}>
										<Figure value={k.amount} worked={k.worked} />
									</Typography>
								</Box>
								<Typography variant="body2" sx={{ m: 0 }}>
									{WORDS.tips[k.kind]}
								</Typography>
							</Box>
						))}
					</Box>
				) : (
					<Typography variant="body2">{WORDS.nothingToCut}</Typography>
				)}
				<Box
					sx={{
						display: "flex",
						flexWrap: "wrap",
						alignItems: "center",
						justifyContent: anyWorked ? "space-between" : "flex-end",
						gap: 1,
						mt: -0.5,
					}}
				>
					{anyWorked && (
						<Typography variant="caption">
							{WORDS.worked}
							<Explain {...INFO.estimated} />
						</Typography>
					)}
					<Button variant="text" onClick={() => setEveryOpen(true)} aria-haspopup="dialog">
						{WORDS.seeEvery}
					</Button>
				</Box>
			</Box>
			<ResponsiveDialog
				open={everyOpen}
				onClose={() => setEveryOpen(false)}
				title={WORDS.everyTitle}
				subtitle={subtitle}
				maxWidth="md"
			>
				<ChargesBreakdown charges={charges} search={search} />
			</ResponsiveDialog>
		</SectionCard>
	);
};
