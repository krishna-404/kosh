import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { MenuItem } from "@connected-repo/ui-mui/form/MenuItem";
import { IconCheck } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Menu } from "@connected-repo/ui-mui/navigation/Menu";
import { HOLDINGS } from "@frontend/copy/holdings.copy";
import type { SortKey } from "./holdings.utils";

const SORT_KEYS: readonly SortKey[] = ["effect", "value", "return"];

interface SortMenuProps {
	/** The button it opened from; null while closed. */
	anchor: HTMLElement | null;
	current: SortKey;
	onPick: (key: SortKey) => void;
	onClose: () => void;
}

/** A phone's choice of order, opened from the bar: each column the desktop table sorts by. */
export const SortMenu = ({ anchor, current, onPick, onClose }: SortMenuProps) => (
	<Menu
		anchorEl={anchor}
		open={anchor !== null}
		onClose={onClose}
		anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
		transformOrigin={{ horizontal: "right", vertical: "top" }}
		slotProps={{ paper: { sx: { minWidth: 220 } } }}
	>
		<Typography
			component="li"
			role="presentation"
			variant="eyebrow"
			sx={{ display: "block", px: 2, pt: 1, pb: 0.5, color: "text.secondary" }}
		>
			{HOLDINGS.sortLabel}
		</Typography>
		{SORT_KEYS.map((key) => {
			const on = current === key;
			return (
				<MenuItem key={key} role="menuitemradio" aria-checked={on} selected={on} onClick={() => onPick(key)}>
					<Box component="span" sx={{ flex: 1 }}>
						{HOLDINGS.sortChoice[key]}
					</Box>
					<IconCheck fontSize="small" aria-hidden sx={{ visibility: on ? "visible" : "hidden" }} />
				</MenuItem>
			);
		})}
	</Menu>
);
