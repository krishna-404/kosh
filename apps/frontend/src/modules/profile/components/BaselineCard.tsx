import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { BASELINE } from "@frontend/copy/baseline.copy";
import { BaselinePicker } from "@frontend/modules/money/components/BaselinePicker";

/** What every "ahead of" and "behind" is against — chosen once, here or on the Overview. */
export const BaselineCard = () => (
	<SectionCard title={BASELINE.title}>
		<Typography variant="body2" sx={{ mb: 1.5 }}>
			{BASELINE.body}
		</Typography>
		<BaselinePicker />
	</SectionCard>
);
