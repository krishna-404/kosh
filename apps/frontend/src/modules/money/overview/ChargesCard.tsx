import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { formatPercent } from "@connected-repo/ui-mui/format/percent";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { CompareBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { KoshTheme } from "@connected-repo/ui-mui/theme/ThemeProvider";
import type { Charges } from "@connected-repo/zod-schemas/kosh/money.zod";
import { INFO } from "@frontend/copy/info.copy";
import { MONEY } from "@frontend/copy/money.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import type { ReactNode } from "react";
import { Explain } from "../components/Explain";
import { linkedRow, RowLink } from "../holdings/RowLink";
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
	/** Room for the years and shares beside the kinds. */
	wide: boolean;
}

const WORDS = OVERVIEW.charges;
/** How many shares are named before "N more shares". */
const TOP_SHARES = 5;

/** A list of label · figure lines, the figure at the right. */
const Lines = ({ title, children }: { title: string; children: ReactNode }) => (
	<Box sx={{ minWidth: 0 }}>
		<Typography variant="overline" component="h3" sx={{ display: "block", mb: 0.5 }}>
			{title}
		</Typography>
		<Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
			{children}
		</Box>
	</Box>
);

const lineSx = (theme: KoshTheme) => ({
	display: "flex",
	justifyContent: "space-between",
	alignItems: "baseline",
	gap: 1.5,
	py: 0.75,
	borderTop: `1px solid ${theme.vars.palette.kosh.line}`,
});

/**
 * "What trading cost": the brokers' bills over the period, split by kind —
 * brokerage, the taxes and exchange fees on each trade, demat charges — then
 * by financial year and by share. A part estimated from the rates, rather
 * than listed by the broker, is marked ≈; one ⓘ under the list says how.
 * Whole rupees: paise are noise at this size.
 */
export const ChargesCard = ({ charges, isPending, failed, onRetry, stale, search, wide }: ChargesCardProps) => {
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
	const largest = Math.max(...charges.kinds.map((k) => Number(k.amount)), 0);
	const anyWorked = charges.kinds.some((k) => k.worked);
	const shares = charges.shares.slice(0, TOP_SHARES);
	const rest = charges.shares.slice(TOP_SHARES);
	const restTotal = rest.reduce((sum, s) => sum + Number(s.amount), 0);
	const unassigned = Number(charges.unassigned);

	return (
		<SectionCard title={WORDS.title} subtitle={subtitle}>
			<Box
				aria-busy={stale}
				sx={[
					{
						display: "grid",
						gridTemplateColumns: wide ? "minmax(0, 3fr) minmax(0, 2fr)" : "minmax(0, 1fr)",
						columnGap: 4,
						rowGap: 2.5,
					},
					staleSx(stale),
				]}
			>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 1.25, minWidth: 0 }}>
					{charges.kinds.map((k) => (
						<CompareBar
							key={k.kind}
							label={WORDS.kinds[k.kind]}
							info={<Explain {...INFO.charges[k.kind]} />}
							value={largest > 0 ? Number(k.amount) / largest : 0}
							color={k.kind === "brokerage" ? "accent" : "alt"}
							figure={
								<>
									{k.worked && "≈ "}
									<Money value={k.amount} />
								</>
							}
						/>
					))}
					{anyWorked && (
						<Typography variant="caption" sx={{ mt: 0.5 }}>
							{WORDS.worked}
							<Explain {...INFO.estimated} />
						</Typography>
					)}
				</Box>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2.5, minWidth: 0 }}>
					{charges.years.length > 1 && (
						<Lines title={WORDS.yearsTitle}>
							{charges.years.map((y) => (
								<Box component="li" key={y.year} sx={lineSx}>
									<Typography variant="body2" component="span">
										{WORDS.year(y.year)}
									</Typography>
									<Money value={y.total} decimals={2} sx={{ fontWeight: 700, fontSize: "0.8125rem" }} />
								</Box>
							))}
						</Lines>
					)}
					{(shares.length > 0 || unassigned >= 0.005) && (
						<Lines title={WORDS.sharesTitle}>
							{shares.map((s) => (
								<Box
									component="li"
									key={s.instrumentId}
									sx={[
										linkedRow,
										lineSx,
										(theme) => ({ "&:hover": { bgcolor: theme.vars.palette.kosh.surface2 } }),
									]}
								>
									<Typography variant="body2" component="span" noWrap sx={{ minWidth: 0 }} title={s.name}>
										<RowLink to={`${scriptPath(s.instrumentId)}${search}`}>{s.symbol || s.name}</RowLink>
									</Typography>
									<Money value={s.amount} decimals={2} sx={{ fontWeight: 700, fontSize: "0.8125rem" }} />
								</Box>
							))}
							{rest.length > 0 && (
								<Box component="li" sx={lineSx}>
									<Typography variant="body2" component="span" sx={{ color: "text.secondary" }}>
										{WORDS.moreShares(rest.length)}
									</Typography>
									<Money value={restTotal} decimals={2} sx={{ fontWeight: 700, fontSize: "0.8125rem" }} />
								</Box>
							)}
							{unassigned >= 0.005 && (
								<Box component="li" sx={lineSx}>
									<Typography variant="body2" component="span">
										{WORDS.unassigned}
									</Typography>
									<Money value={charges.unassigned} decimals={2} sx={{ fontWeight: 700, fontSize: "0.8125rem" }} />
								</Box>
							)}
						</Lines>
					)}
				</Box>
			</Box>
		</SectionCard>
	);
};
