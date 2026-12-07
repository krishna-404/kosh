import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import { UPLOAD } from "@frontend/copy/statements.copy";
import { datesKeptWords } from "../plan.utils";
import { useHistory } from "../statements.queries";
import { NextDownloads } from "./NextDownloads";

const STEPS_SHOWN = 3;

interface SameFileAgainProps {
	accountId: string;
	broker: Broker | null;
}

/**
 * Under "already in" or "nothing new": most often the broker's site kept the
 * dates chosen for the last download. Says so, then the first few files
 * Kosh still needs, so the next download is the right one.
 */
export const SameFileAgain = ({ accountId, broker }: SameFileAgainProps) => {
	const history = useHistory(accountId);
	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
				<Typography variant="subtitle2" component="h3">
					{UPLOAD.sameDates}
				</Typography>
				<Typography variant="body2" component="p" sx={{ m: 0 }}>
					{datesKeptWords(broker)}
				</Typography>
			</Box>
			{history.data && (
				<NextDownloads
					steps={history.data.plan.next}
					broker={broker}
					withOptional={false}
					atMost={STEPS_SHOWN}
					title={UPLOAD.stillNeeded}
					datesNote={false}
				/>
			)}
		</Box>
	);
};
