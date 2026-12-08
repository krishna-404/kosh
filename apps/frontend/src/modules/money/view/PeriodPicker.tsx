import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { MenuItem } from "@connected-repo/ui-mui/form/MenuItem";
import { IconCheck, IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Menu } from "@connected-repo/ui-mui/navigation/Menu";
import { PERIODS, type Period } from "@connected-repo/zod-schemas/kosh/money.zod";
import { MONEY } from "@frontend/copy/money.copy";
import { VIEW } from "@frontend/copy/view.copy";
import { useState } from "react";

interface PeriodPickerProps {
	value: Period;
	onPick: (period: Period) => void;
}

/**
 * The header's period: one small button ("Period 1Y") that opens the list,
 * so the choice takes no more room than the baseline beside it.
 */
export const PeriodPicker = ({ value, onPick }: PeriodPickerProps) => {
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	const close = () => setAnchor(null);

	return (
		<>
			<Button
				variant="outlined"
				size="small"
				endIcon={<IconChevronDown />}
				onClick={(event) => setAnchor(event.currentTarget)}
				aria-haspopup="menu"
				aria-expanded={anchor !== null}
			>
				<Typography component="span" variant="caption" sx={{ color: "text.secondary", mr: 0.75 }}>
					{VIEW.periodButton}
				</Typography>
				{VIEW.chip[value]}
			</Button>
			<Menu
				anchorEl={anchor}
				open={anchor !== null}
				onClose={close}
				slotProps={{ paper: { sx: { minWidth: 220 } }, list: { "aria-label": VIEW.periodLabel } }}
			>
				{PERIODS.map((period) => {
					const on = period === value;
					return (
						<MenuItem
							key={period}
							role="menuitemradio"
							aria-checked={on}
							selected={on}
							onClick={() => {
								close();
								if (!on) onPick(period);
							}}
						>
							<Box component="span" sx={{ flex: 1 }}>
								{MONEY.period[period]}
							</Box>
							<IconCheck fontSize="small" aria-hidden sx={{ visibility: on ? "visible" : "hidden" }} />
						</MenuItem>
					);
				})}
				<Typography
					component="li"
					role="presentation"
					variant="caption"
					sx={{ display: "block", px: 2, pt: 1, pb: 0.5, color: "text.secondary" }}
				>
					{VIEW.rangeHint}
				</Typography>
			</Menu>
		</>
	);
};
