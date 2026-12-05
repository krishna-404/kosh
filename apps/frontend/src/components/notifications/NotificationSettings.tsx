import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Switch } from "@connected-repo/ui-mui/form/Switch";
import { formatDayLabel } from "@connected-repo/ui-mui/format/date";
import { IconInstall } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { DeviceListItem } from "@connected-repo/zod-schemas/device/device.zod";
import { usePwaInstallCtx } from "@frontend/components/notifications/PwaInstallHost";
import { ASKS_COPY } from "@frontend/copy/asks.copy";
import { ROUTES } from "@frontend/copy/nav.copy";
import { NOTIFICATIONS_COPY } from "@frontend/copy/notifications.copy";
import { useDeviceHere } from "@frontend/lib/device/use-device-here";
import { useNotificationPreferences } from "@frontend/lib/notifications/use-notification-preferences";
import { blockedHelpHere, usePushSwitch } from "@frontend/lib/push/use-push-switch";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";

const PLATFORM_WORDS = { ios: "iPhone or iPad", android: "Android", desktop: "Computer" } as const;

/** "Safari on iPhone", "Chrome on Android", "Kosh app on Windows". */
const describe = (device: Pick<DeviceListItem, "browser" | "os" | "model" | "platform" | "isStandalone">) => {
	const where = device.model ?? device.os ?? PLATFORM_WORDS[device.platform];
	const what = device.isStandalone ? "Kosh app" : (device.browser ?? "Browser");
	return `${what} on ${where}`;
};

const Row = ({ title, detail, trailing }: { title: ReactNode; detail?: ReactNode; trailing?: ReactNode }) => (
	<Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, py: 1 }}>
		<Box sx={{ minWidth: 0 }}>
			<Typography variant="body1" sx={{ fontWeight: 600 }}>
				{title}
			</Typography>
			{detail && (
				<Typography variant="caption" color="text.secondary" component="div">
					{detail}
				</Typography>
			)}
		</Box>
		{trailing}
	</Box>
);

/**
 * This device on the profile (ported from MyPropInfo): whether Kosh is
 * installed here, with Install until it is; push notifications here, with the
 * one way forward for this device (switch, install first, open the installed
 * app, or where to unblock them); and the person's other devices, each with
 * its own app and notifications. Push and installs are per device: an
 * iPhone's Safari counts as installed when its own Home Screen app is.
 */
export const NotificationSettings = () => {
	const pwa = usePwaInstallCtx();
	const here = useDeviceHere();
	const devices = useQuery(orpc.devices.list.queryOptions());
	const { standing, isPending, turnOn, turnOff } = usePushSwitch();
	const email = useNotificationPreferences();
	const navigate = useNavigate();
	const isInstalledHere = pwa.isStandalone || pwa.isInstalled || here.data?.installedHere === true;
	const others = devices.data?.filter((device) => !device.isThisDevice) ?? [];

	const pushDetail = {
		on: "On for this device. In-app notifications land in the bell either way.",
		off: "Off for this device. In-app notifications land in the bell either way.",
		blocked: `${ASKS_COPY.push.blocked} ${blockedHelpHere()}`,
		install_first: ASKS_COPY.push.installWhy,
		open_installed: ASKS_COPY.push.openInstalled,
		unsupported: ASKS_COPY.push.unsupported,
	}[standing];

	return (
		<SectionCard title="Notifications and this device" subtitle="Installs and push are per device; email follows you.">
			<Row
				title="Kosh app"
				detail={
					isInstalledHere
						? "Installed on this device."
						: here.data?.probablyUninstalled
							? "It was installed here once and seems to be gone. Install it again to open Kosh in one tap."
							: "Open Kosh in one tap, in its own window."
				}
				trailing={
					!isInstalledHere &&
					pwa.canInstall && (
						<Button
							variant="outlined"
							size="small"
							startIcon={<IconInstall />}
							onClick={() => void pwa.install()}
							data-testid="install-app"
						>
							Install
						</Button>
					)
				}
			/>
			<Row
				title="Push notifications"
				detail={pushDetail}
				trailing={
					standing === "install_first" ? (
						<Button
							variant="outlined"
							size="small"
							startIcon={<IconInstall />}
							disabled={isPending}
							onClick={() => void turnOn()}
						>
							{ASKS_COPY.push.installAction}
						</Button>
					) : standing === "on" || standing === "off" ? (
						<Switch
							checked={standing === "on"}
							disabled={isPending}
							onChange={(event) => void (event.target.checked ? turnOn() : turnOff())}
							slotProps={{ input: { "aria-label": "Push notifications on this device" } }}
						/>
					) : null
				}
			/>
			<Row
				title={NOTIFICATIONS_COPY.emailRow}
				detail={email.isEmailOn ? NOTIFICATIONS_COPY.emailOn : NOTIFICATIONS_COPY.emailOff}
				trailing={
					<Switch
						checked={email.isEmailOn}
						disabled={!email.preferences || email.isSaving}
						onChange={(event) => email.setAllEmail(event.target.checked)}
						slotProps={{ input: { "aria-label": "Email notifications" } }}
					/>
				}
			/>
			<Row
				title={NOTIFICATIONS_COPY.chooseRow}
				detail={NOTIFICATIONS_COPY.chooseBody}
				trailing={
					<Button
						variant="outlined"
						size="small"
						onClick={() => navigate(ROUTES.notifications)}
						data-testid="notification-choices"
					>
						{NOTIFICATIONS_COPY.choose}
					</Button>
				}
			/>
			{others.length > 0 && (
				<Box sx={{ pt: 1 }}>
					<Typography variant="overline" color="text.secondary">
						Your other devices
					</Typography>
					{others.map((device) => (
						<Row
							key={device.id}
							title={describe(device)}
							detail={[
								device.installedHere ? "App installed" : "App not installed",
								device.pushHere ? "notifications on" : "notifications off",
								`last seen ${formatDayLabel(device.lastSeenAt).toLowerCase()}`,
							].join(" · ")}
						/>
					))}
				</Box>
			)}
		</SectionCard>
	);
};
