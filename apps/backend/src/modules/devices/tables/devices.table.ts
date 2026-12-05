import { BaseTable } from "@backend/db/base_table";
import type {
	AppPlatform,
	DevicePermission,
} from "@connected-repo/zod-schemas/device/device.zod";
import type { InstallTry } from "@connected-repo/zod-schemas/device/install_tries";

/**
 * One row per device, per account: installs,
 * push and permissions for the phone, tablet or computer in the person's
 * hand, keyed by the device cookie (`kosh_device`). Replaces `push_devices`
 * (rows copied by migration 0019 with the key `legacy-<id>`, which never
 * counts as "this device"). Ported from MyPropInfo. Only what a rule or a screen reads; the rules
 * (an iPhone's Safari paired with its Home Screen app, probably uninstalled)
 * are `@connected-repo/zod-schemas/device/devices`, applied when read.
 */
export class DeviceTable extends BaseTable {
	readonly table = "devices";

	columns = this.setColumns(
		(t) => ({
			id: t.ulidWithDefault().primaryKey(),
			userId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "CASCADE",
			}),
			deviceKey: t.string(64),
			platform: t.string(10).narrowType((t) => t<AppPlatform>()),
			// From the user agent (`describeClientDevice`).
			browser: t.string(64).nullable(),
			os: t.string(64).nullable(),
			model: t.string(64).nullable(),
			// The signature that pairs an iPhone's Safari with its Home Screen app; nothing more.
			osVersion: t.string(32).nullable(),
			screen: t.string(32).nullable(),
			timeZone: t.string(64).nullable(),
			language: t.string(35).nullable(),
			isStandalone: t.boolean().default(false),
			installedAt: t.timestampNumber().nullable(),
			openedInstalledAt: t.timestampNumber().nullable(),
			pushPermission: t
				.string(12)
				.narrowType((t) => t<DevicePermission>())
				.nullable(),
			// Push: the address, and when and why it stopped (`PushOffReason` in the domain).
			fcmToken: t.text().nullable(),
			pushOffAt: t.timestampNumber().nullable(),
			pushOffReason: t.string(30).nullable(),
			installTries: t.json<InstallTry>().nullable(),
			firstSeenAt: t.timestampNumber(),
			lastSeenAt: t.timestampNumber(),
			...t.timestampsAsNumbers(),
		}),
		(t) => [
			t.unique(["userId", "deviceKey"], {
				name: "devices_user_device_key_idx",
			}),
			// One live holder of a push address; `reportDevice` turns the others off first.
			t.unique(["fcmToken"], {
				name: "devices_fcm_token_live_idx",
				where: "fcm_token IS NOT NULL AND push_off_at IS NULL",
			}),
		],
	);
}
