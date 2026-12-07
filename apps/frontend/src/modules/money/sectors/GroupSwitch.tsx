import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { SECTORS } from "@frontend/copy/sectors.copy";

type Grouping = "each" | "bySector";

interface GroupSwitchProps {
	value: boolean;
	onChange: (bySector: boolean) => void;
	phone: boolean;
}

/** Holdings' one switch: one row per share, or the shares under their sectors. */
export const GroupSwitch = ({ value, onChange, phone }: GroupSwitchProps) => (
	<Segmented<Grouping>
		ariaLabel={SECTORS.groupLabel}
		size="sm"
		fullWidth={phone}
		value={value ? "bySector" : "each"}
		onChange={(next) => onChange(next === "bySector")}
		options={[
			{ value: "each", label: SECTORS.group.each },
			{ value: "bySector", label: SECTORS.group.bySector },
		]}
		sx={{ alignSelf: phone ? "stretch" : "flex-start" }}
	/>
);
