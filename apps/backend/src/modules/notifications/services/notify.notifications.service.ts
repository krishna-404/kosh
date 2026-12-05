import { env } from "@backend/configs/env.config";
import { db } from "@backend/db/db";
import { notificationRequestedEventDef } from "@backend/events/events.schema";
import { tbus } from "@backend/events/tbus";
import { logger } from "@backend/utils/logger.utils";
import {
	triggerNotification,
	upsertSubscriber,
} from "@backend/utils/notifications.utils";
import {
	channelsFor,
	isSilent,
	type NotificationKind,
} from "@connected-repo/zod-schemas/notifications/notifications";
import type { Static } from "pg-tbus";

/**
 * The one way Kosh tells a person something (ported from MyPropInfo). Their
 * choices and whether they have a device to push to decide the channels here,
 * in the request; the bus carries the message to Novu with retries, so a slow
 * or absent Novu never slows or fails what caused it.
 *
 * A push shows one line of title and two or three of body: the title says who
 * did what in a few words, the body is facts, and never an amount.
 */
interface NotificationMessage {
	title: string;
	body: string;
	/** The in-app path a tap opens, e.g. `/accounts/<id>?tab=statements`. */
	path: string;
}

/** Whether any of the person's devices has a live push address. */
const hasPushDevice = async (userId: string): Promise<boolean> =>
	await db.devices
		.where({ userId, pushOffAt: null, fcmToken: { not: null } })
		.exists();

/** Tell each person once. Never throws: a message that cannot be queued is logged, never undoes the action. */
export const notify = async (
	userIds: ReadonlyArray<string | null | undefined>,
	kind: NotificationKind,
	message: NotificationMessage,
): Promise<void> => {
	for (const userId of new Set(
		userIds.filter((id): id is string => Boolean(id)),
	)) {
		try {
			const user = await db.users
				.where({ id: userId })
				.select("notificationPrefs")
				.takeOptional();
			if (!user) continue;
			const channels = channelsFor(
				kind,
				user.notificationPrefs,
				await hasPushDevice(userId),
			);
			if (isSilent(channels)) continue;
			await tbus.publish(
				notificationRequestedEventDef.from({
					userId,
					kind,
					...message,
					...channels,
				}),
			);
		} catch (error) {
			logger.warn(
				{ err: error, kind, userId },
				"Could not queue a notification",
			);
		}
	}
};

/** The bus handler: make sure Novu knows the person, then run the one `activity` workflow. Throws so the bus retries. */
export const notificationRequestedHandler = async (props: {
	input: Static<typeof notificationRequestedEventDef.schema>;
}): Promise<void> => {
	const { userId, ...message } = props.input;
	const user = await db.users
		.where({ id: userId })
		.select("name", "email", "emailVerified")
		.takeOptional();
	if (!user) return;
	// Only a confirmed address is written to: an unconfirmed one may be someone else's.
	await upsertSubscriber(userId, {
		email: user.emailVerified ? user.email : null,
		firstName: user.name,
	});
	await triggerNotification({
		workflowId: "activity",
		subscriberId: userId,
		payload: { ...message, url: `${env.WEBAPP_URL}${message.path}` },
	});
};
