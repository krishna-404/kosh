import { db } from "@backend/db/db";
import { deviceKeyOf } from "@backend/modules/devices/device_cookie.devices.middleware";
import { pushOffDevice } from "@backend/modules/devices/services/push.devices.service";
import { reportDevice } from "@backend/modules/devices/services/report.devices.service";
import { buildInboxCredentials } from "@backend/modules/notifications/services/inbox_credentials.notifications.service";
import { rpcProtectedProcedure } from "@backend/procedures/protected.procedure";
import { rpcSuperAdminProcedure } from "@backend/procedures/super_admin.procedure";
import { triggerNotification } from "@backend/utils/notifications.utils";
import {
	type NotificationPreferences,
	notificationPreferencesZod,
} from "@connected-repo/zod-schemas/notifications/notifications";
import { zString } from "@connected-repo/zod-schemas/zod_utils";
import { z } from "zod";

const TEST_PUSH_WORKFLOW_ID = "test-push";

/**
 * What builds from before `devices.*` call (an installed app still open on
 * the old version): kept as adapters onto the device record until every
 * device has updated, then removed. New code calls `devices.report` and
 * `devices.pushOff`.
 */
const registerDevice = rpcProtectedProcedure
	.input(
		z.object({
			fcmToken: zString.min(1).max(4096),
			userAgent: zString.max(1024).nullish(),
			platform: zString.max(20).nullish(),
			pwaInstalled: z.boolean().optional(),
			pwaStandaloneLaunch: z.boolean().optional(),
		}),
	)
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input, context: { user, reqHeaders } }) => {
		const deviceKey = deviceKeyOf(reqHeaders);
		if (deviceKey)
			await reportDevice({
				userId: user.id,
				deviceKey,
				report: {
					fcmToken: input.fcmToken,
					pushPermission: "granted",
					...(input.pwaStandaloneLaunch ? { isStandalone: true } : {}),
				},
				headers: reqHeaders,
			});
		return { ok: true as const };
	});

const revokeDevice = rpcProtectedProcedure
	.input(z.object({ fcmToken: zString.min(1).max(4096) }))
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input, context: { user, reqHeaders } }) => {
		await pushOffDevice({
			userId: user.id,
			deviceKey: deviceKeyOf(reqHeaders),
			fcmToken: input.fcmToken,
			reason: "signed_out",
		});
		return { ok: true as const };
	});

const inboxCredentials = rpcProtectedProcedure
	.output(
		z
			.object({
				subscriberId: z.string(),
				subscriberHash: z.string(),
			})
			.nullable(),
	)
	.handler(async ({ context: { user } }) => {
		return buildInboxCredentials(user.id);
	});

// Behind super-admin gate — any authenticated user calling this could spam
// their own OS-level push and consume Novu quota. The super-admin procedure
// also layers a 30 req/min rate limit for a second line of defense.
const testSendPush = rpcSuperAdminProcedure
	.input(
		z.object({
			title: zString.min(1).max(200).default("Hello from Novu"),
			body: zString.min(1).max(500).default("Push + Inbox pipe is live."),
		}),
	)
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input, context: { user } }) => {
		await triggerNotification({
			workflowId: TEST_PUSH_WORKFLOW_ID,
			subscriberId: user.id,
			payload: { title: input.title, body: input.body },
		});
		return { ok: true as const };
	});

/** The person's choices per kind and channel; empty means every default. */
const preferences = rpcProtectedProcedure
	.output(notificationPreferencesZod)
	.handler(
		async ({ context: { user } }): Promise<NotificationPreferences> =>
			(await db.users.find(user.id).select("notificationPrefs"))
				.notificationPrefs ?? {},
	);

const setPreferences = rpcProtectedProcedure
	.input(notificationPreferencesZod)
	.output(notificationPreferencesZod)
	.handler(async ({ input, context: { user } }) => {
		await db.users.find(user.id).update({ notificationPrefs: input });
		return input;
	});

export const notificationsRouter = {
	preferences,
	setPreferences,
	registerDevice,
	revokeDevice,
	inboxCredentials,
	testSendPush,
};
