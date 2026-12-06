import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { ProgressTrack } from "@connected-repo/ui-mui/kosh/Bars";
import { IconCheck } from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Stat } from "@connected-repo/ui-mui/kosh/Stat";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { DividendList } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { paiseShown, rupees } from "../dividends.utils";

interface DividendsSummaryProps {
	data: DividendList;
	busy: boolean;
	/** "Mark all as arrived as announced" — absent for someone who cannot record. */
	onMarkAll?: () => void;
}

/**
 * What returns count — the headline, final — and beside it the person's
 * own record: what reached the bank, how many are not recorded yet, and
 * what is worth following up. Someone who can record gets the one primary
 * action here, marking every open one as arrived as announced; someone who
 * cannot is told who can.
 */
export const DividendsSummary = ({ data, busy, onMarkAll }: DividendsSummaryProps) => {
	const { counted, received, open, followUp } = data;

	return (
		<SectionCard>
			<Box
				sx={{
					display: "grid",
					gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(240px, 0.75fr) minmax(0, 2fr)" },
					alignItems: "center",
					gap: { xs: 2, md: 3 },
				}}
			>
				<Stat
					size="lg"
					label={D.summary.counted}
					value={<Money value={counted.total} decimals={paiseShown(counted.total)} figure />}
					hint={D.summary.countedHint(counted.count)}
				/>
				<Box
					sx={(theme) => ({
						minWidth: 0,
						display: "flex",
						flexDirection: "column",
						gap: 2,
						borderTop: { xs: `1px solid ${theme.vars.palette.kosh.line}`, md: "none" },
						borderLeft: { xs: "none", md: `1px solid ${theme.vars.palette.kosh.line}` },
						pt: { xs: 2, md: 0 },
						pl: { xs: 0, md: 3 },
					})}
				>
					<Box
						sx={{
							display: "grid",
							gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
							columnGap: 2.5,
							rowGap: 2,
						}}
					>
						<Stat
							label={D.summary.received}
							value={<Money value={received.total} decimals={paiseShown(received.total)} />}
							hint={
								<>
									{D.summary.receivedHint(received.count, counted.count)}
									<ProgressTrack
										value={counted.count > 0 ? received.count / counted.count : 0}
										ariaLabel={D.summary.recordedBar}
										sx={{ mt: 0.75, maxWidth: 200 }}
									/>
								</>
							}
						/>
						<Stat
							label={D.summary.open}
							value={D.summary.openCount(open.count)}
							hint={open.count > 0 ? D.summary.openHint(rupees(open.total)) : D.summary.openNone}
						/>
						<Stat
							label={D.summary.followUp}
							value={
								<Money value={followUp.total} decimals={paiseShown(followUp.total)} sign="always" />
							}
							hint={
								followUp.count > 0 ? D.summary.followUpHint(followUp.count) : D.summary.followUpNone
							}
						/>
					</Box>

					{onMarkAll && open.count > 0 && (
						<Box
							sx={{
								display: "flex",
								flexWrap: "wrap",
								alignItems: "center",
								justifyContent: "space-between",
								columnGap: 2,
								rowGap: 1.25,
							}}
						>
							<Typography variant="body2" sx={{ flex: "1 1 240px", minWidth: 0 }}>
								{D.summary.markAllHint(open.count)}
							</Typography>
							<Button
								variant="contained"
								startIcon={<IconCheck />}
								disabled={busy}
								onClick={onMarkAll}
								sx={{
									width: { xs: "100%", sm: "auto" },
									// The label is long: on a phone it gets the whole width, and a second
									// line on a narrow one rather than running off the card.
									whiteSpace: { xs: "normal", sm: "nowrap" },
									px: { xs: 1.5, sm: 2.5 },
									py: { xs: 1.25, sm: 0 },
									lineHeight: 1.25,
									"& .MuiButton-startIcon": { display: { xs: "none", sm: "inherit" } },
								}}
							>
								{D.summary.markAll(open.count, rupees(open.total))}
							</Button>
						</Box>
					)}
					{!onMarkAll && <Typography variant="body2">{D.whoCanRecord}</Typography>}
				</Box>
			</Box>
		</SectionCard>
	);
};
