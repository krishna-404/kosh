import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { FormControlLabel } from "@connected-repo/ui-mui/form/FormControl";
import { Switch } from "@connected-repo/ui-mui/form/Switch";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney, toNumber } from "@connected-repo/ui-mui/format/money";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Fno } from "@connected-repo/zod-schemas/kosh/fno.zod";
import { FNO } from "@frontend/copy/fno.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { useState } from "react";
import { staleSx } from "./overview.utils";
import { useFnoTogether } from "./use-fno-together";

interface FnoCardProps {
	fno: Fno | undefined;
	isPending: boolean;
	/** What to say when F&O could not be loaded; null when it was. */
	failed: string | null;
	onRetry: () => void;
	/** These are still the figures of the selection being left. */
	stale: boolean;
	/** What the shares made in the same period (moneyStory's `made`), for the together view. */
	sharesMade: number | null;
}

/** Underlyings shown before "Show all". */
const FIRST = 6;

const headline = (net: number): string => {
	if (Math.abs(net) < 0.5) return FNO.level;
	return net > 0 ? FNO.made(formatMoney(net)) : FNO.lost(formatMoney(-net));
};

const listSx = { listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: 1 } as const;
const lineSx = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 1.5 } as const;

/**
 * F&O, on its own card: what it made or lost after charges, year by year, on
 * what, and what it cost. Never folded into the shares' return — F&O money is
 * margin, so a percentage on it would mislead. A person who wants one number
 * turns on "together", which adds the two in rupees only. Hidden for anyone
 * with no F&O at all.
 */
export const FnoCard = ({ fno, isPending, failed, onRetry, stale, sharesMade }: FnoCardProps) => {
	const [together, setTogether] = useFnoTogether();
	const [allUnderlyings, setAllUnderlyings] = useState(false);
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
	const showAllTime = fno.first !== null && fno.first < fno.window.from && Math.abs(allTime - net) >= 0.5;
	const underlyings = allUnderlyings ? fno.underlyings : fno.underlyings.slice(0, FIRST);

	return (
		<SectionCard title={FNO.title} subtitle={FNO.subtitle}>
			<Box aria-busy={stale} sx={[{ display: "flex", flexDirection: "column", gap: 2.5 }, staleSx(stale)]}>
				<Stat
					size="lg"
					label={headline(net)}
					value={<Money value={net} tone="auto" sign="always" />}
					hint={
						<>
							{FNO.afterCharges}
							{showAllTime && fno.first && ` · ${FNO.allTime(formatMoney(allTime, { sign: "always" }), formatDate(fno.first))}`}
						</>
					}
				/>

				{sharesMade !== null && (
					<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
						<FormControlLabel
							control={<Switch checked={together} onChange={(_, on) => setTogether(on)} />}
							label={FNO.together}
						/>
						{together && (
							<>
								<Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 2, md: 4 } }}>
									<Stat label={FNO.sharesMade} value={<Money value={sharesMade} tone="auto" sign="always" />} />
									<Stat label={FNO.fnoMade} value={<Money value={net} tone="auto" sign="always" />} />
									<Stat label={FNO.bothMade} value={<Money value={sharesMade + net} tone="auto" sign="always" />} />
								</Box>
								<Typography variant="caption">{FNO.togetherNote}</Typography>
							</>
						)}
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
										</Typography>
									</Typography>
									<Money value={y.net} tone="auto" sign="always" />
								</Box>
								{y.detail ? (
									<Typography variant="caption" component="div">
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
										{FNO.noDetail}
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
							{FNO.onWhatNote}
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
						<Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
							{FNO.chargesTitle}
						</Typography>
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
