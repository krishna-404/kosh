import { CircularProgress } from "@connected-repo/ui-mui/feedback/CircularProgress";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconUpdate } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useTopInset } from "@frontend/components/layout/top-inset";
import { UPDATE_COPY } from "@frontend/copy/install.copy";
import { takeNewVersion, useNewVersion } from "@frontend/lib/app-update/app-update";
import { useState } from "react";

/**
 * A new version on its way (lib/app-update): a strip across the top that says
 * the version is downloading, then updating as it goes in on its own. It takes
 * its own room above the page and pushes the app down (`useTopInset`), so it
 * never covers what is on screen. While the person is on a form the version waits, and the
 * strip keeps out of the way. Update shows only when a ready version did not
 * go in on its own. Rendered at the root, so it shows on the sign-in pages too.
 */
export function UpdateBanner() {
	const stage = useNewVersion((state) => state.stage);
	const isHeld = useNewVersion((state) => state.isHeld);
	const [isUpdating, setIsUpdating] = useState(false);
	const [strip, setStrip] = useState<HTMLElement | null>(null);
	useTopInset(strip);

	if (stage === "none" || isHeld) return null;
	const isWorking = stage === "downloading" || stage === "updating" || isUpdating;
	const text =
		stage === "downloading"
			? UPDATE_COPY.downloading
			: isWorking
				? UPDATE_COPY.updating
				: UPDATE_COPY.ready;

	return (
		<Box
			ref={setStrip}
			data-testid="update-banner"
			sx={(theme) => ({
				// In the page's flow, at the very top: it pushes the app down rather than covering
				// it, and stays in view as the page scrolls.
				position: "sticky",
				top: 0,
				zIndex: theme.zIndex.snackbar + 2,
				pt: "env(safe-area-inset-top)",
				bgcolor: "background.paper",
			})}
		>
			<Banner
				calm
				icon={isWorking ? <CircularProgress size={16} aria-label={text} /> : <IconUpdate fontSize="inherit" />}
				sx={{ borderRadius: 0, alignItems: "center" }}
				action={
					isWorking ? undefined : (
						<Button
							size="small"
							variant="contained"
							onClick={() => {
								setIsUpdating(true);
								void takeNewVersion();
							}}
						>
							{UPDATE_COPY.update}
						</Button>
					)
				}
			>
				{text}
			</Banner>
		</Box>
	);
}
