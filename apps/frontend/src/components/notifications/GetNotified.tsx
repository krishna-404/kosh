import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import {
	DEFAULT_CHANNELS,
	isChannelOn,
	NOTIFICATION_KINDS,
	type NotificationPreferences,
	TEAM_KINDS,
	withChannel,
} from "@connected-repo/zod-schemas/notifications/notifications";
import { NOTIFICATIONS_COPY } from "@frontend/copy/notifications.copy";
import { useNotificationPreferences } from "@frontend/lib/notifications/use-notification-preferences";
import { type PushStanding, usePushSwitch } from "@frontend/lib/push/use-push-switch";
import { notify } from "@frontend/utils/notify";

/** What needs you soon: the kinds that push by default (the team's own alerts aside). */
const URGENT = NOTIFICATION_KINDS.filter((kind) => DEFAULT_CHANNELS[kind].push && !TEAM_KINDS.has(kind));

/** Whether any urgent kind already reaches the person by email. */
const urgentEmailOn = (preferences: NotificationPreferences): boolean =>
	URGENT.some((kind) => isChannelOn(preferences, kind, "email"));

const withUrgentEmail = (preferences: NotificationPreferences): NotificationPreferences =>
	URGENT.reduce((next, kind) => withChannel(next, kind, "email", true), preferences);

type GetNotifiedWay = "push" | "email" | "email_too" | null;

/**
 * The next way a person lacks (ported from MyPropInfo's "Get notified" rule):
 * notifications on this device first; with those on, or where this device
 * cannot have them, email; with both, nothing. What a device needs to make it
 * work (installing first on an iPhone, the browser's own prompt) comes only
 * after the tap, never in the offer.
 */
export function nextWay(standing: PushStanding, preferences: NotificationPreferences | undefined): GetNotifiedWay {
	if (standing === "off" || standing === "install_first") return "push";
	if (!preferences || urgentEmailOn(preferences)) return null;
	return standing === "on" ? "email_too" : "email";
}

/**
 * The offer, where a person waits on someone else: one line and one button,
 * gone the moment the way is on.
 */
export function GetNotified({ why }: { why: string }) {
	const push = usePushSwitch();
	const prefs = useNotificationPreferences();
	const way = nextWay(push.standing, prefs.preferences);
	if (!way) return null;

	const label =
		way === "push"
			? NOTIFICATIONS_COPY.getNotified
			: way === "email_too"
				? NOTIFICATIONS_COPY.getNotifiedEmailToo
				: NOTIFICATIONS_COPY.getNotifiedEmail;
	const act = () => {
		if (way === "push") {
			void push.turnOn();
			return;
		}
		if (!prefs.preferences) return;
		prefs.save(withUrgentEmail(prefs.preferences));
		notify(NOTIFICATIONS_COPY.emailTurnedOn);
	};

	return (
		<Banner
			tone="info"
			calm
			action={
				<Button
					size="small"
					variant="outlined"
					disabled={push.isPending || prefs.isSaving}
					onClick={act}
					data-testid="get-notified"
				>
					{label}
				</Button>
			}
		>
			{why}
		</Banner>
	);
}
