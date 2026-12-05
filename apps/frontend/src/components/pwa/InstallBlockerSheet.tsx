import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { InstallBlocker } from "@connected-repo/zod-schemas/device/device.zod";
import { INSTALL_COPY } from "@frontend/copy/install.copy";
import { releaseFocus } from "@frontend/utils/install-prompt";
import { useState } from "react";
import { reportInstallBlocker } from "./install-tries";

const COPY = INSTALL_COPY.blocker;

/** Answers after which the steps are worth showing again. */
const SHOW_AGAIN: ReadonlySet<InstallBlocker> = new Set(["couldnt_find", "too_many_steps", "later"]);

/**
 * "What happened?", asked once on an iPhone of someone who opened the Add to
 * Home Screen steps an hour or more ago and has not opened the app from the
 * Home Screen since: whether they could not find the buttons, found it too
 * many steps, would rather stay in Safari, or did add it. The answer goes to
 * this device's record (`devices.recordInstallTry`); closing without one is
 * kept as `skipped`, so it is never asked again.
 */
export function InstallBlockerSheet({
	isOpen,
	onClose,
	onShowSteps,
}: {
	isOpen: boolean;
	onClose: () => void;
	onShowSteps: () => void;
}) {
	const [answer, setAnswer] = useState<InstallBlocker | null>(null);

	const close = () => {
		releaseFocus();
		if (!answer) reportInstallBlocker("skipped");
		onClose();
	};

	const choose = (reason: InstallBlocker) => {
		setAnswer(reason);
		reportInstallBlocker(reason);
	};

	const actions =
		answer === null ? undefined : (
			<>
				<Button variant="text" onClick={close}>
					{COPY.close}
				</Button>
				{SHOW_AGAIN.has(answer) && (
					<Button
						variant="contained"
						onClick={() => {
							releaseFocus();
							onClose();
							onShowSteps();
						}}
					>
						{COPY.show}
					</Button>
				)}
			</>
		);

	return (
		<ResponsiveDialog open={isOpen} onClose={close} title={COPY.title} actions={actions} maxWidth="xs">
			<Box data-testid="install-blocker" sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
				{answer === null ? (
					<>
						<Typography variant="body2" color="text.secondary">
							{COPY.question}
						</Typography>
						{COPY.reasons.map((reason) => (
							<Button
								key={reason.value}
								variant="outlined"
								onClick={() => choose(reason.value)}
								sx={{ justifyContent: "flex-start" }}
							>
								{reason.label}
							</Button>
						))}
					</>
				) : (
					<Typography variant="body2">{COPY.thanks}</Typography>
				)}
			</Box>
		</ResponsiveDialog>
	);
}
