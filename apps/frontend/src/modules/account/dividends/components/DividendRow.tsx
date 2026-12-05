import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import {
	IconAlert,
	IconCheck,
	IconClock,
	IconEdit,
	IconMore,
} from "@connected-repo/ui-mui/kosh/icons";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { Tag, type TagTone } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import type { ReactNode } from "react";
import { dividendFacts, paiseShown, rowChoices, scriptName } from "../dividends.utils";
import { Facts } from "./Facts";
import { ReceiptLine } from "./ReceiptLine";
import { rowAreas, rowGrid } from "./rowGrid";

const STATE_TAG = {
	open: { tone: "neutral", icon: <IconClock /> },
	received: { tone: "new", icon: <IconCheck /> },
	// Something to chase, not something wrong.
	missing: { tone: "pending", icon: <IconAlert /> },
} satisfies Record<Dividend["state"], { tone: TagTone; icon: ReactNode }>;

/** What a row offers someone who can record. */
export interface RowHandlers {
	/** Open "What reached the bank" for it. */
	onRecord: (dividend: Dividend) => void;
	/** Open the row's menu beside the button pressed. */
	onMenu: (anchor: HTMLElement, dividend: Dividend) => void;
}

interface DividendRowProps {
	dividend: Dividend;
	/** Absent for someone who cannot record: the row is then words and figures only. */
	handlers?: RowHandlers;
	/** Below desktop width everything a row offers is in its menu. */
	compact: boolean;
	busy: boolean;
}

/**
 * One dividend: the script, the ex-date and the working, the amount returns
 * count (final), whether it reached the bank in a tag, and — once recorded —
 * what arrived, when, and any difference to follow up.
 */
export const DividendRow = ({ dividend, handlers, compact, busy }: DividendRowProps) => {
	const name = scriptName(dividend);
	const tag = STATE_TAG[dividend.state];
	const date = formatDate(dividend.exDate);
	const recorded = dividend.state === "received";
	const withActions = handlers !== undefined;

	return (
		<Box
			component="li"
			sx={[rowGrid(withActions), rowAreas(withActions), { minHeight: 60, py: { xs: 1.25, md: 1 } }]}
		>
			<Typography
				variant="subtitle2"
				component="div"
				sx={{
					gridArea: "name",
					display: "flex",
					flexWrap: "wrap",
					alignItems: "center",
					columnGap: 1,
					rowGap: 0.5,
					minWidth: 0,
				}}
			>
				<Box component="span" sx={{ overflowWrap: "anywhere" }}>
					{name}
				</Box>
				{dividend.symbol !== "" && dividend.symbol !== name && (
					<Typography variant="caption" component="span">
						{dividend.symbol}
					</Typography>
				)}
				{dividend.source === "person" && <Tag icon={<IconEdit />}>{D.byHand}</Tag>}
			</Typography>

			<Facts parts={dividendFacts(dividend)} gridArea="facts" />

			<Box
				sx={{ gridArea: "state", display: "flex", alignItems: "center", mt: { xs: 0.75, md: 0 } }}
			>
				<Tag tone={tag.tone} icon={tag.icon}>
					{D.state[dividend.state]}
				</Tag>
			</Box>

			<ReceiptLine dividend={dividend} />

			<Box
				sx={{
					gridArea: "amount",
					textAlign: "right",
					alignSelf: { xs: "start", md: "center" },
					pt: { xs: "1px", md: 0 },
				}}
			>
				<Money
					value={dividend.amount}
					decimals={paiseShown(dividend.amount)}
					// One added by hand is a record only: it is listed, plainly not counted.
					sx={(theme) => ({
						fontWeight: 600,
						...(!dividend.counted && { color: theme.vars.palette.kosh.ink3 }),
					})}
				/>
			</Box>

			{handlers && (
				<Box
					sx={{
						gridArea: "actions",
						display: "flex",
						justifyContent: "flex-end",
						alignItems: "center",
						gap: 0.25,
						alignSelf: { xs: "start", md: "center" },
						// The buttons are taller than the text beside them; keep the row's rhythm.
						my: { xs: -1.25, md: -0.5 },
						mr: { xs: -1, md: -1 },
					}}
				>
					{!compact && (
						<Button
							variant="text"
							aria-label={recorded ? D.act.changeLabel(name, date) : D.act.recordLabel(name, date)}
							disabled={busy}
							onClick={() => handlers.onRecord(dividend)}
						>
							{recorded ? D.act.change : D.act.record}
						</Button>
					)}
					{compact || rowChoices(dividend).length > 0 ? (
						<IconButton
							aria-label={D.act.menu(name, date)}
							aria-haspopup="menu"
							disabled={busy}
							onClick={(event) => handlers.onMenu(event.currentTarget, dividend)}
						>
							<IconMore />
						</IconButton>
					) : (
						// Keeps the button in line with the rows above and below it.
						<Box aria-hidden sx={{ width: 44, flex: "none" }} />
					)}
				</Box>
			)}
		</Box>
	);
};
