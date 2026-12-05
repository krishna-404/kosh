import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconClose } from "@connected-repo/ui-mui/kosh/icons";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import { isAskSnoozed } from "@connected-repo/zod-schemas/device/asks";
import { ASKS_COPY } from "@frontend/copy/asks.copy";
import { askStateOf, mayAskNow, useAsksStore } from "@frontend/lib/asks/asks.store";
import { getDeviceEnv } from "@frontend/lib/device/device-env";
import { pushConfigured, usePushSwitch } from "@frontend/lib/push/use-push-switch";
import { useEffect, useState } from "react";

/** Not straight away: the page comes first, and the install offer has its moment. */
const ASK_AFTER_MS = 4000;

/**
 * The push ask, in the signed-in shell (ported from MyPropInfo's asks): one
 * line that says what notifications are for, with Turn on and Not now. Not
 * now comes back after 3, 7, 14, then 30 days, on every device; a refusal in
 * the browser keeps it quiet for a month. On an iPhone outside the app it
 * offers the install instead, and asks again the moment the app is opened
 * from the Home Screen (`pending_install`). Never in the same visit as the
 * install offer, never where push is on here, never where it can't work.
 */
export function PushAsk() {
	const { standing, isPending, turnOn } = usePushSwitch();
	const [isShown, setIsShown] = useState(false);
	const isAskable = standing === "off" || standing === "install_first";

	useEffect(() => {
		if (!pushConfigured() || !isAskable) {
			setIsShown(false);
			return;
		}
		let isLive = true;
		const timer = window.setTimeout(() => {
			void (async () => {
				const store = useAsksStore.getState();
				await store.ensureLoaded();
				// The app opened from the Home Screen after an install made for notifications: ask now.
				// Not now still holds there, and it asks once a visit like every ask.
				const state = askStateOf("push");
				const isAwaitedInstall =
					getDeviceEnv().isStandalone &&
					state?.pendingInstallSince !== undefined &&
					!isAskSnoozed(state, Date.now()) &&
					!useAsksStore.getState().shownThisVisit.push;
				const isAllowed =
					isAwaitedInstall ||
					(!useAsksStore.getState().shownThisVisit.install && (await mayAskNow("push")));
				if (!isLive || !isAllowed) return;
				useAsksStore.getState().markShown("push");
				setIsShown(true);
			})();
		}, ASK_AFTER_MS);
		return () => {
			isLive = false;
			window.clearTimeout(timer);
		};
	}, [isAskable]);

	if (!isShown || !isAskable) return null;

	const notNow = () => {
		setIsShown(false);
		void useAsksStore.getState().record("push", "snoozed");
	};

	const isInstall = standing === "install_first";
	return (
		<Banner
			tone="info"
			title={ASKS_COPY.push.title}
			sx={{ mb: 2 }}
			action={
				<Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
					<Button
						size="small"
						variant="contained"
						disabled={isPending}
						onClick={async () => {
							const result = await turnOn();
							if (result !== "off") setIsShown(false);
						}}
					>
						{isInstall ? ASKS_COPY.push.installAction : ASKS_COPY.push.turnOn}
					</Button>
					<IconButton size="small" aria-label={ASKS_COPY.notNow} onClick={notNow}>
						<IconClose fontSize="small" />
					</IconButton>
				</Box>
			}
		>
			{isInstall ? ASKS_COPY.push.installFirst : ASKS_COPY.push.why}
		</Banner>
	);
}
