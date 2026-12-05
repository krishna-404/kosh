import { db } from "@backend/db/db";
import type { DeviceListItem } from "@connected-repo/zod-schemas/device/device.zod";
import { isInstalledHere } from "@connected-repo/zod-schemas/device/devices";
import { factsOf } from "./device_state.devices.service";

/**
 * The person's devices, for the profile, newest first: what each is, whether
 * the app is installed and push is on there, and which one is in their hand.
 * Rows copied from `push_devices` (`legacy-…`) are listed only while push is
 * on there, as the device they were.
 */
export const listDevices = async (
	userId: string,
	deviceKey: string | null,
	now = Date.now(),
): Promise<DeviceListItem[]> => {
	const rows = await db.devices
		.where({ userId })
		.order({ lastSeenAt: "DESC" })
		.select(
			"id",
			"deviceKey",
			"platform",
			"browser",
			"os",
			"model",
			"osVersion",
			"screen",
			"timeZone",
			"language",
			"isStandalone",
			"installedAt",
			"openedInstalledAt",
			"fcmToken",
			"pushOffAt",
			"pushOffReason",
			"lastSeenAt",
		);
	const facts = rows.map((row) => ({
		row,
		facts: factsOf({
			...row,
			userId,
			installTries: null,
			pushPermission: null,
		}),
	}));
	return facts
		.filter(
			({ row, facts: device }) =>
				!row.deviceKey.startsWith("legacy-") || device.hasLivePush,
		)
		.map(({ row, facts: device }) => ({
			id: row.id,
			platform: row.platform,
			browser: row.browser,
			os: row.os,
			model: row.model,
			isStandalone: row.isStandalone,
			isThisDevice: deviceKey !== null && row.deviceKey === deviceKey,
			installedHere: isInstalledHere(
				device,
				facts.filter((other) => other.row !== row).map((other) => other.facts),
				now,
			),
			pushHere: device.hasLivePush,
			lastSeenAt: row.lastSeenAt,
		}));
};
