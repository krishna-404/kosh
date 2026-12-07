import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { toNumber } from "@connected-repo/ui-mui/format/money";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { PnlSector } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { PNL } from "@frontend/copy/pnl.copy";
import { largest } from "../overview/overview.utils";

interface PnlSectorsCardProps {
	sectors: PnlSector[];
	phone: boolean;
}

/**
 * What each sector's scripts made or lost over the header's days — sales,
 * what is still held and dividends — the biggest loss first and the shares
 * with no sector known last, each with a bar from the centre so the biggest
 * loss and the biggest gain stand out.
 */
export const PnlSectorsCard = ({ sectors, phone }: PnlSectorsCardProps) => {
	if (sectors.length === 0) return null;
	const max = largest(sectors.map((s) => toNumber(s.made)));
	return (
		<SectionCard
			padding="none"
			title={PNL.sectorsTitle}
			action={
				<Typography variant="caption" sx={{ flex: "0 1 auto", textAlign: "right" }}>
					{PNL.sectorsCaption}
				</Typography>
			}
		>
			<Box
				component="ul"
				sx={(theme) => ({
					listStyle: "none",
					m: 0,
					p: 0,
					"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
				})}
			>
				{sectors.map((s) => (
					<Box
						component="li"
						key={s.sector ?? ""}
						sx={{
							display: "grid",
							gridTemplateColumns: phone ? "minmax(0, 1fr) 64px 92px" : "minmax(0, 1fr) 140px 110px",
							alignItems: "center",
							columnGap: 1.5,
							minHeight: 52,
							px: 2.5,
							py: 1,
						}}
					>
						<Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
							<Typography variant="subtitle2" component="div">
								{s.sector ?? PNL.notKnown}
							</Typography>
							<Typography variant="caption" component="div">
								{PNL.scripts(s.scripts)}
							</Typography>
						</Box>
						<DivergingBar value={toNumber(s.made)} max={max} width={phone ? 64 : 140} />
						<Money
							value={s.made}
							sign="always"
							tone="auto"
							notation={phone ? "compact" : "full"}
							sx={{ textAlign: "right", fontWeight: 700 }}
						/>
					</Box>
				))}
			</Box>
		</SectionCard>
	);
};
