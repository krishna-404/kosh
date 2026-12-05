import { deviceKeyOf } from "@backend/modules/devices/device_cookie.devices.middleware";
import {
	asksOf,
	recordAsk,
} from "@backend/modules/devices/services/asks.devices.service";
import { deviceStateFor } from "@backend/modules/devices/services/device_state.devices.service";
import { recordDeviceInstallTry } from "@backend/modules/devices/services/install_tries.devices.service";
import { listDevices } from "@backend/modules/devices/services/list.devices.service";
import { pushOffDevice } from "@backend/modules/devices/services/push.devices.service";
import { reportDevice } from "@backend/modules/devices/services/report.devices.service";
import { rpcProtectedProcedure } from "@backend/procedures/protected.procedure";
import {
	asksZod,
	deviceHereZod,
	deviceInstallTryInputZod,
	deviceListItemZod,
	devicePushOffInputZod,
	deviceReportInputZod,
	recordAskInputZod,
} from "@connected-repo/zod-schemas/device/device.zod";
import { z } from "zod";

const ok = z.object({ ok: z.literal(true) });

/**
 * What the device in the person's hand is and can do: sent on start, on
 * return to the front, on a permission change and with a new push address.
 * A call without the device cookie (a bearer client) is taken and changes
 * nothing.
 */
const report = rpcProtectedProcedure
	.input(deviceReportInputZod)
	.output(ok)
	.handler(async ({ input, context: { user, reqHeaders } }) => {
		const deviceKey = deviceKeyOf(reqHeaders);
		if (deviceKey)
			await reportDevice({
				userId: user.id,
				deviceKey,
				report: input,
				headers: reqHeaders,
			});
		return { ok: true as const };
	});

/** A step of an install try on this device, or the answer to "what happened?". */
const recordInstallTry = rpcProtectedProcedure
	.input(deviceInstallTryInputZod)
	.output(ok)
	.handler(async ({ input, context: { user, reqHeaders } }) => {
		const deviceKey = deviceKeyOf(reqHeaders);
		if (deviceKey)
			await recordDeviceInstallTry({
				userId: user.id,
				deviceKey,
				input,
				headers: reqHeaders,
			});
		return { ok: true as const };
	});

/** Push stops on this device: switched off here, or signing out. */
const pushOff = rpcProtectedProcedure
	.input(devicePushOffInputZod)
	.output(ok)
	.handler(async ({ input, context: { user, reqHeaders } }) => {
		await pushOffDevice({
			userId: user.id,
			deviceKey: deviceKeyOf(reqHeaders),
			fcmToken: input.fcmToken,
			reason: input.reason,
		});
		return { ok: true as const };
	});

/** What this device may be offered: installed here, push here, the install offer due. */
const here = rpcProtectedProcedure
	.output(deviceHereZod)
	.handler(async ({ context: { user, reqHeaders } }) =>
		deviceStateFor(user.id, deviceKeyOf(reqHeaders)),
	);

/** The person's devices, for the profile. */
const list = rpcProtectedProcedure
	.output(z.array(deviceListItemZod))
	.handler(async ({ context: { user, reqHeaders } }) =>
		listDevices(user.id, deviceKeyOf(reqHeaders)),
	);

/** What the person has answered to each device ask, on every device. */
const asks = rpcProtectedProcedure
	.output(asksZod)
	.handler(async ({ context: { user } }) => asksOf(user.id));

/** Not now, allowed, refused, or waiting for the install. */
const recordAskAnswer = rpcProtectedProcedure
	.input(recordAskInputZod)
	.output(z.object({ asks: asksZod }))
	.handler(async ({ input, context: { user } }) => ({
		asks: await recordAsk({
			userId: user.id,
			kind: input.kind,
			outcome: input.outcome,
		}),
	}));

export const devicesRouter = {
	report,
	recordInstallTry,
	pushOff,
	here,
	list,
	asks,
	recordAsk: recordAskAnswer,
};
