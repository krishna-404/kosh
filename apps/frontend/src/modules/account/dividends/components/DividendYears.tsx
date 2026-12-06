import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Collapse } from "@connected-repo/ui-mui/feedback/Collapse";
import { ButtonBase } from "@connected-repo/ui-mui/form/ButtonBase";
import { IconAlert, IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { INFO } from "@frontend/copy/info.copy";
import { Explain } from "@frontend/modules/money/components/Explain";
import { useId } from "react";
import { type DividendYear, paiseShown, rupees } from "../dividends.utils";
import { DividendRow, type RowHandlers } from "./DividendRow";
import { Facts } from "./Facts";
import { headingAreas, rowGrid } from "./rowGrid";

interface YearSectionProps {
	year: DividendYear<Dividend>;
	open: boolean;
	onToggle: () => void;
	handlers?: RowHandlers;
	compact: boolean;
	busy: boolean;
}

/** One financial year: a heading that opens and closes it, with its total, then its dividends. */
const YearSection = ({ year, open, onToggle, handlers, compact, busy }: YearSectionProps) => {
	const headingId = useId();
	const listId = useId();
	const withActions = handlers !== undefined;
	const notRecorded = year.open > 0 ? [D.list.open(year.open)] : [];
	const toFollow = year.followUp > 0 ? [D.list.followUp(year.followUp)] : [];
	// On a phone the tag's words join this line instead of taking a line of their own.
	const counts = [
		D.list.count(year.dividends.length),
		...notRecorded,
		...(compact ? toFollow : []),
	];
	// Said in one piece, in a fixed order, however the heading is laid out.
	const spoken = [
		D.list.year(year.label),
		D.list.count(year.dividends.length),
		...notRecorded,
		...toFollow,
		D.list.yearTotal(rupees(year.total)),
	].join(", ");

	return (
		<Box
			component="section"
			aria-labelledby={headingId}
			sx={(theme) => ({ borderTop: `1px solid ${theme.vars.palette.kosh.line}` })}
		>
			<Typography variant="subtitle2" component="h3" sx={{ m: 0 }}>
				<ButtonBase
					id={headingId}
					aria-label={spoken}
					aria-expanded={open}
					aria-controls={open ? listId : undefined}
					onClick={onToggle}
					sx={[
						rowGrid(withActions),
						headingAreas(withActions),
						(theme) => ({
							width: "100%",
							minHeight: 56,
							py: 1,
							textAlign: "left",
							font: "inherit",
							bgcolor: theme.vars.palette.kosh.surface2,
							transition: theme.transitions.create("background-color", { duration: 200 }),
							"&:hover": { bgcolor: theme.vars.palette.kosh.accentSoft },
							"&.Mui-focusVisible": {
								outline: `2px solid ${theme.vars.palette.kosh.accent}`,
								outlineOffset: -2,
							},
						}),
					]}
				>
					<Box
						component="span"
						sx={{ gridArea: "name", display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}
					>
						<Box
							component="span"
							aria-hidden
							sx={(theme) => ({
								display: "grid",
								flex: "none",
								width: 22,
								ml: -0.5,
								color: theme.vars.palette.kosh.ink2,
								transform: open ? "none" : "rotate(-90deg)",
								transition: theme.transitions.create("transform", { duration: 200 }),
								"& svg": { fontSize: 22 },
							})}
						>
							<IconChevronDown />
						</Box>
						{D.list.year(year.label)}
					</Box>
					{/* Under the label, clear of the arrow. */}
					<Facts parts={counts} gridArea="facts" inset={26} />
					{!compact && (
						<Box component="span" sx={{ gridArea: "state", display: "flex" }}>
							{year.followUp > 0 && (
								<Tag tone="pending" icon={<IconAlert />}>
									{D.list.followUp(year.followUp)}
								</Tag>
							)}
						</Box>
					)}
					<Box component="span" sx={{ gridArea: "amount", textAlign: "right" }}>
						<Money value={year.total} decimals={paiseShown(year.total)} sx={{ fontWeight: 700 }} />
					</Box>
				</ButtonBase>
			</Typography>
			<Collapse in={open} unmountOnExit>
				<Box
					component="ul"
					id={listId}
					sx={(theme) => ({
						m: 0,
						p: 0,
						listStyle: "none",
						"& > li": { borderTop: `1px solid ${theme.vars.palette.kosh.line}` },
					})}
				>
					{year.dividends.map((dividend) => (
						<DividendRow
							key={dividend.id}
							dividend={dividend}
							handlers={handlers}
							compact={compact}
							busy={busy}
						/>
					))}
				</Box>
			</Collapse>
		</Box>
	);
};

interface DividendYearsProps {
	years: readonly DividendYear<Dividend>[];
	/** Which years are open, by the year they start in. */
	isOpen: (startYear: number) => boolean;
	onToggle: (startYear: number) => void;
	/** Absent for someone who cannot record. */
	handlers?: RowHandlers;
	compact: boolean;
	busy: boolean;
}

/**
 * Every dividend, newest first, a financial year at a time. The latest year
 * starts open and the earlier ones closed, each showing its total, how many
 * are not recorded and how many to follow up — so forty rows read as four
 * lines until one is opened.
 */
export const DividendYears = ({
	years,
	isOpen,
	onToggle,
	handlers,
	compact,
	busy,
}: DividendYearsProps) => (
	<SectionCard
		title={D.list.title}
		subtitle={
			<>
				{D.list.subtitle}
				<Explain {...INFO.exDate} />
			</>
		}
		padding="none"
		sx={{ overflow: "hidden" }}
	>
		<Box sx={{ mt: 0.75 }}>
			{years.map((year) => (
				<YearSection
					key={year.startYear}
					year={year}
					open={isOpen(year.startYear)}
					onToggle={() => onToggle(year.startYear)}
					handlers={handlers}
					compact={compact}
					busy={busy}
				/>
			))}
		</Box>
	</SectionCard>
);
