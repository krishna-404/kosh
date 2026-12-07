import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney, toNumber } from "@connected-repo/ui-mui/format/money";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Fno } from "@connected-repo/zod-schemas/kosh/fno.zod";
import { fnoInReturn } from "@connected-repo/zod-schemas/users/view.zod";
import { FNO } from "@frontend/copy/fno.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { useState } from "react";
import { useView } from "../view.queries";
import { staleSx } from "./overview.utils";

interface FnoCardProps {
	fno: Fno | undefined;
	isPending: boolean;
	/** What to say when F&O could not be loaded; null when it was. */
	failed: string | null;
	onRetry: () => void;
	/** These are still the figures of the selection being left. */
	stale: boolean;
	/** What the shares made in the same period (moneyStory's `made`), added to F&O when F&O is chosen in the header beside one kind only. */
	sharesMade: number | null;
}

/** Underlyings shown before "Show all". */
const FIRST = 6;

const headline = (net: number, traded: boolean): string => {
	if (!traded) return FNO.noneTraded;
	if (Math.abs(net) < 0.5) return FNO.level;
	return net > 0 ? FNO.made : FNO.lost;
};

const listSx = { listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: 1 } as const;
const lineSx = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 1.5 } as const;

/**
 * F&O, on its own card: what it made or lost after charges, year by year, on
 * what, and what it cost. F&O alone gets no percentage — its money is
 * margin. With F&O chosen in the header beside equity and commodity, the
 * return above already counts it (the accounts as stated), and the card says
 * so; beside one kind only, the two are added here, in rupees only.
 * Everything follows the header's period: the years it touches, and the Tax
 * P&L of those years. Hidden for anyone with no F&O at all.
 */
export const FnoCard = ({ fno, isPending, failed, onRetry, stale, sharesMade }: FnoCardProps) => {
	const { kinds } = useView().view;
	// In the return above already: adding it again here would count it twice.
	const counted = fnoInReturn(kinds);
	const together = kinds.includes("fno") && !counted;
	const [allUnderlyings, setAllUnderlyings] = useState(false);
	// F&O not chosen in the header: nothing about it shows.
	if (!kinds.includes("fno")) return null;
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
	if (isPending)
		return (
			<SectionCard title={FNO.title}>
				<Skeleton variant="rounded" height={120} />
			</SectionCard>
		);
	if (!fno?.any) return null;

	const net = toNumber(fno.net);
	const allTime = toNumber(fno.netAllTime);
	// The window is shorter than F&O's whole history: say the all-time figure too.
	const showAllTime = fno.first !== null && fno.first <= fno.window.from && Math.abs(allTime - net) >= 0.5;
	const traded = fno.years.some((y) => y.days > 0);
	const underlyings = allUnderlyings ? fno.underlyings : fno.underlyings.slice(0, FIRST);

	return (
		<SectionCard title={FNO.title} subtitle={counted ? FNO.subtitleCounted : FNO.subtitle}>
			<Box aria-busy={stale} sx={[{ display: "flex", flexDirection: "column", gap: 2.5 }, staleSx(stale)]}>
				<Stat
					size="lg"
					label={headline(net, traded)}
					value={<Money value={net} tone="auto" sign="always" />}
					hint={
						<>
							{FNO.afterCharges}
							{showAllTime &&
								fno.first &&
								` · ${FNO.allTime(allTime > 0, formatMoney(Math.abs(allTime)), formatDate(fno.first))}`}
						</>
					}
				/>

				{sharesMade !== null && together && traded && (
					<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
						<Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 2, md: 4 } }}>
							<Stat label={FNO.sharesMade} value={<Money value={sharesMade} tone="auto" sign="always" />} />
							<Stat label={FNO.fnoMade} value={<Money value={net} tone="auto" sign="always" />} />
							<Stat label={FNO.bothMade} value={<Money value={sharesMade + net} tone="auto" sign="always" />} />
						</Box>
						<Typography variant="caption">{FNO.togetherNote}</Typography>
					</Box>
				)}

				<Box component="section">
					<Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
						{FNO.yearsTitle}
					</Typography>
					<Box component="ul" sx={listSx}>
						{fno.years.map((y) => (
							<Box component="li" key={y.year} sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
								<Box sx={lineSx}>
									<Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
										{FNO.year(y.year)}
										<Typography component="span" variant="caption" sx={{ ml: 1 }}>
											{FNO.days(y.days)}
											{y.partFrom && ` · ${FNO.partFrom(formatDate(y.partFrom))}`}
											{y.partTo && ` · ${FNO.partTo(formatDate(y.partTo))}`}
										</Typography>
									</Typography>
									<Money value={y.net} tone="auto" sign="always" />
								</Box>
								{y.detail ? (
									<Typography variant="caption" component="div">
										{(y.partFrom || y.partTo) && `${FNO.wholeYear} `}
										{FNO.options} {formatMoney(y.detail.options, { sign: "always" })}
										{toNumber(y.detail.futures) !== 0 &&
											` · ${FNO.futures} ${formatMoney(y.detail.futures, { sign: "always" })}`}
										{` · ${FNO.charges} ${formatMoney(y.detail.charges)}`}
										{!y.detail.to.endsWith("-03-31") && ` · ${FNO.soFar(formatDate(y.detail.to))}`}
										{!y.detail.agrees && (
											<Box component="span" sx={{ display: "block", color: "warning.main" }}>
												{FNO.disagrees}
											</Box>
										)}
									</Typography>
								) : (
									<Typography variant="caption" component="div">
										{y.reportable ? FNO.noDetail : FNO.ledgerOnly}
									</Typography>
								)}
							</Box>
						))}
						{fno.years.length === 0 && <Typography variant="body2">{FNO.noneInPeriod}</Typography>}
					</Box>
				</Box>

				{fno.underlyings.length > 0 && (
					<Box component="section">
						<Typography variant="subtitle2" component="h3">
							{FNO.onWhatTitle}
						</Typography>
						<Typography variant="caption" component="p" sx={{ mt: 0.25, mb: 1 }}>
							{fno.reports && FNO.onWhatNote(fno.reports.first, fno.reports.last)}
							{fno.reports && !fno.reports.whole && ` ${FNO.wholeYears}`}
						</Typography>
						<Box component="ul" sx={listSx}>
							{underlyings.map((u) => (
								<Box component="li" key={u.name} sx={lineSx}>
									<Typography variant="body2" sx={{ color: "text.primary" }}>
										{u.name}
										<Typography component="span" variant="caption" sx={{ ml: 1 }}>
											{FNO.contracts(u.contracts)}
										</Typography>
									</Typography>
									<Money value={u.amount} tone="auto" sign="always" />
								</Box>
							))}
						</Box>
						{fno.underlyings.length > FIRST && (
							<Button variant="text" onClick={() => setAllUnderlyings((was) => !was)} sx={{ mt: 0.5 }}>
								{allUnderlyings ? FNO.showFewer : FNO.showAll(fno.underlyings.length)}
							</Button>
						)}
					</Box>
				)}

				{fno.charges.length > 0 && (
					<Box component="section">
						<Typography variant="subtitle2" component="h3">
							{FNO.chargesTitle}
						</Typography>
						{fno.reports && (
							<Typography variant="caption" component="p" sx={{ mt: 0.25, mb: 1 }}>
								{FNO.chargesNote(fno.reports.first, fno.reports.last)}
							</Typography>
						)}
						<Box component="ul" sx={listSx}>
							{fno.charges.map((c) => (
								<Box component="li" key={c.kind} sx={lineSx}>
									<Typography variant="body2">{FNO.chargeKinds[c.kind]}</Typography>
									<Money value={c.amount} />
								</Box>
							))}
						</Box>
					</Box>
				)}
			</Box>
		</SectionCard>
	);
};
