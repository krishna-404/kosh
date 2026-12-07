import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { formatMoney, toNumber } from "@connected-repo/ui-mui/format/money";
import { DivergingBar } from "@connected-repo/ui-mui/kosh/Bars";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Pnl } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { INFO, type Note } from "@frontend/copy/info.copy";
import { PNL, PNL_INFO } from "@frontend/copy/pnl.copy";
import { Explain } from "../components/Explain";
import { largest, roundsToZero } from "../overview/overview.utils";
import { type PartKey, partLines } from "./pnl.utils";

interface MadeCardProps {
	pnl: Pnl;
	/** "since 31 Dec 2024", "from 1 Mar 2025 to 30 Jun 2025", or that it is the whole history. */
	when: string;
	phone: boolean;
}

/** The ⓘ beside each line. */
const NOTES: Record<PartKey, Note> = {
	realised: PNL_INFO.realised,
	unrealised: PNL_INFO.unrealised,
	dividends: INFO.dividends,
	interest: INFO.interest,
	charges: INFO.fees,
	fno: INFO.fnoCounted,
	other: PNL_INFO.other,
};

const caption = (key: PartKey, amount: number): string => {
	if (key === "interest") return amount >= 0 ? PNL.captions.interestPaid : PNL.captions.interestCharged;
	return PNL.captions[key];
};

/**
 * What the money made or lost over the header's days, said first, then the
 * lines it is made of — each with a bar from the centre, right for made and
 * left for lost — adding up exactly to it.
 */
export const MadeCard = ({ pnl, when, phone }: MadeCardProps) => {
	const made = toNumber(pnl.made);
	const level = roundsToZero(made);
	const lines = partLines(pnl.parts);
	const max = largest(lines.map((l) => l.amount));
	const headline = level
		? PNL.level
		: made > 0
			? PNL.made(formatMoney(made))
			: PNL.lost(formatMoney(-made));

	return (
		<SectionCard>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 1, rowGap: 0.25, mb: 2.5 }}>
				<Typography
					variant="h2"
					component="p"
					sx={(theme) => ({
						m: 0,
						color: level
							? theme.vars.palette.kosh.ink
							: made > 0
								? theme.vars.palette.kosh.pos
								: theme.vars.palette.kosh.neg,
					})}
				>
					{headline}
				</Typography>
				<Typography variant="body2" component="span">
					{when}
				</Typography>
			</Box>

			<Typography variant="overline" component="h2" sx={{ m: 0 }}>
				{PNL.partsTitle}
			</Typography>
			<Box
				component="ul"
				sx={(theme) => ({
					listStyle: "none",
					m: 0,
					p: 0,
					"& > li + li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
				})}
			>
				{lines.map((line) => (
					<Box
						component="li"
						key={line.key}
						sx={{
							display: "grid",
							gridTemplateColumns: phone ? "minmax(0, 1fr) auto" : "minmax(0, 1fr) 140px 110px",
							alignItems: "center",
							columnGap: 1.5,
							py: 1.25,
						}}
					>
						<Box sx={{ minWidth: 0 }}>
							<Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
								<Typography variant="subtitle2" component="span">
									{PNL.parts[line.key]}
								</Typography>
								<Explain {...NOTES[line.key]} title={PNL.parts[line.key]} />
							</Box>
							<Typography variant="caption" component="div">
								{caption(line.key, line.amount)}
							</Typography>
						</Box>
						{!phone && <DivergingBar value={line.amount} max={max} width={140} />}
						<Money
							value={line.amount}
							sign="always"
							tone="auto"
							sx={{ textAlign: "right", fontWeight: 700 }}
						/>
					</Box>
				))}
			</Box>
			<Box
				sx={(theme) => ({
					display: "flex",
					justifyContent: "space-between",
					alignItems: "baseline",
					gap: 1.5,
					pt: 1.25,
					borderTop: `1.5px solid ${theme.vars.palette.kosh.line2}`,
				})}
			>
				<Typography variant="subtitle2" component="span">
					{PNL.inAll}
				</Typography>
				<Money value={made} sign="always" tone="auto" sx={{ fontWeight: 700 }} />
			</Box>
			{pnl.chargesApart && (
				<Typography variant="caption" component="p" sx={{ mt: 1.5, mb: 0 }}>
					{PNL.chargesApart(formatMoney(pnl.chargesApart))}
				</Typography>
			)}
		</SectionCard>
	);
};
