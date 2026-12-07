import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { CompareBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { KoshTheme } from "@connected-repo/ui-mui/theme/ThemeProvider";
import type { ChargeKind, Charges } from "@connected-repo/zod-schemas/kosh/charges.zod";
import { INFO } from "@frontend/copy/info.copy";
import { scriptPath } from "@frontend/copy/nav.copy";
import { OVERVIEW } from "@frontend/copy/overview.copy";
import type { ReactNode } from "react";
import { Explain } from "../components/Explain";
import { linkedRow, RowLink } from "../holdings/RowLink";
import { CUT_COLOR, LAW_COLOR, splitCharges } from "./charges.utils";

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

const figureSx = { fontWeight: 700, fontSize: "0.8125rem" } as const;

interface ChargesBreakdownProps {
	charges: Charges;
	/** The scope and period, carried onto a share's page. */
	search: string;
}

/**
 * Every charge over the period: each kind (coloured by whether it is set by
 * law or the person's to cut, as on the card), then each financial year and
 * each share. A part estimated from the rates, rather than listed by the
 * broker, is marked ≈; one ⓘ under the kinds says how. Whole rupees for the
 * kinds, paise for the years and shares.
 */
export const ChargesBreakdown = ({ charges, search }: ChargesBreakdownProps) => {
	const largest = Math.max(...charges.kinds.map((k) => Number(k.amount)), 0);
	const anyWorked = charges.kinds.some((k) => k.worked);
	const cuttable = new Set<ChargeKind>(splitCharges(charges.kinds).cut.kinds.map((k) => k.kind));
	const shares = charges.shares.slice(0, TOP_SHARES);
	const rest = charges.shares.slice(TOP_SHARES);
	const restTotal = rest.reduce((sum, s) => sum + Number(s.amount), 0);
	const unassigned = Number(charges.unassigned);

	return (
		<Box
			sx={{
				display: "grid",
				gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 3fr) minmax(0, 2fr)" },
				columnGap: 4,
				rowGap: 2.5,
			}}
		>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1.25, minWidth: 0 }}>
				<Typography variant="overline" component="h3" sx={{ display: "block" }}>
					{WORDS.kindsTitle}
				</Typography>
				{charges.kinds.map((k) => (
					<CompareBar
						key={k.kind}
						label={WORDS.kinds[k.kind]}
						info={<Explain {...INFO.charges[k.kind]} />}
						value={largest > 0 ? Number(k.amount) / largest : 0}
						color={cuttable.has(k.kind) ? CUT_COLOR : LAW_COLOR}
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
								<Money value={y.total} decimals={2} sx={figureSx} />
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
								<Money value={s.amount} decimals={2} sx={figureSx} />
							</Box>
						))}
						{rest.length > 0 && (
							<Box component="li" sx={lineSx}>
								<Typography variant="body2" component="span" sx={{ color: "text.secondary" }}>
									{WORDS.moreShares(rest.length)}
								</Typography>
								<Money value={restTotal} decimals={2} sx={figureSx} />
							</Box>
						)}
						{unassigned >= 0.005 && (
							<Box component="li" sx={lineSx}>
								<Typography variant="body2" component="span">
									{WORDS.unassigned}
								</Typography>
								<Money value={charges.unassigned} decimals={2} sx={figureSx} />
							</Box>
						)}
					</Lines>
				)}
			</Box>
		</Box>
	);
};
