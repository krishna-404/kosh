import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { BASELINE } from "@frontend/copy/baseline.copy";
import { useBaseline, useSetBaseline } from "../baseline.queries";

/**
 * Which benchmark everything is compared with first. The same setting
 * wherever it shows (Profile, the overview's comparison): changing it here
 * changes it everywhere.
 */
export const BaselinePicker = ({ size = "md" }: { size?: "md" | "sm" }) => {
	const baseline = useBaseline();
	const { set } = useSetBaseline();
	// Nothing to choose between until there are two.
	if (baseline.options.length < 2) return null;
	return (
		<Segmented
			ariaLabel={BASELINE.pickerLabel}
			size={size}
			value={baseline.slug}
			onChange={set}
			options={baseline.options.map((o) => ({ value: o.slug, label: o.name }))}
		/>
	);
};
