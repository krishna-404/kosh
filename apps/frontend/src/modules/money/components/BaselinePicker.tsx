import { Button } from "@connected-repo/ui-mui/form/Button";
import { IconChevronDown } from "@connected-repo/ui-mui/kosh/icons";
import { VIEW } from "@frontend/copy/view.copy";
import { useState } from "react";
import { BaselineDialog } from "../view/BaselineDialog";
import { useView } from "../view.queries";

/**
 * What the money is compared with, as a button that opens the picker. The
 * same setting as the header's: changing it here changes it everywhere.
 */
export const BaselinePicker = ({ size = "md" }: { size?: "md" | "sm" }) => {
	const { baselines } = useView();
	const [open, setOpen] = useState(false);
	const main = baselines[0];
	if (!main) return null;
	return (
		<>
			<Button
				variant="outlined"
				size={size === "sm" ? "small" : "medium"}
				endIcon={<IconChevronDown />}
				aria-haspopup="dialog"
				aria-label={VIEW.baselines.title}
				onClick={() => setOpen(true)}
			>
				{VIEW.baselines.button(main.name, baselines.length - 1)}
			</Button>
			<BaselineDialog open={open} onClose={() => setOpen(false)} />
		</>
	);
};
