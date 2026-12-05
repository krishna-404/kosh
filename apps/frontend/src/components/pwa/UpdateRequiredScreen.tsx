import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Stack } from "@connected-repo/ui-mui/layout/Stack";
import { useUpdateRequired } from "@frontend/lib/app-update/app-update";
import { RecoveryActions } from "./RecoveryActions";

/**
 * The server no longer serves this build and taking the new version on its own did not help
 * (lib/app-update): say so over everything, with the two ways out. Rendered
 * outside the router, so it shows even when a screen has failed.
 */
export function UpdateRequiredScreen() {
	const isRequired = useUpdateRequired((state) => state.isRequired);
	if (!isRequired) return null;
	return (
		<Box
			role="alertdialog"
			aria-labelledby="update-required-title"
			sx={{
				position: "fixed",
				inset: 0,
				zIndex: (theme) => theme.zIndex.modal + 10,
				display: "grid",
				placeItems: "center",
				px: 2,
				bgcolor: "background.default",
			}}
		>
			<Stack spacing={2} alignItems="center" sx={{ textAlign: "center", maxWidth: 360 }}>
				<Typography id="update-required-title" variant="h5" component="h1" fontWeight={700}>
					Update needed
				</Typography>
				<Typography color="text.secondary">
					This version of Kosh is out of date. Update to carry on; you stay signed in.
				</Typography>
				<RecoveryActions tryLabel="Update" />
			</Stack>
		</Box>
	);
}
