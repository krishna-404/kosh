import { change } from "../db_script";

// One device record (installs, push, permissions, install tries) per device
// per account, keyed by the device cookie `kosh_device` (ported from
// MyPropInfo). Also the person's answers to the device asks (`users.asks`).
change(async (db) => {
	await db.createTable(
		"devices",
		(t) => ({
			id: t.string(26).primaryKey(),
			userId: t.uuid().foreignKey("users", "id", {
				onUpdate: "RESTRICT",
				onDelete: "CASCADE",
			}),
			deviceKey: t.string(64),
			platform: t.string(10),
			browser: t.string(64).nullable(),
			os: t.string(64).nullable(),
			model: t.string(64).nullable(),
			osVersion: t.string(32).nullable(),
			screen: t.string(32).nullable(),
			timeZone: t.string(64).nullable(),
			language: t.string(35).nullable(),
			isStandalone: t.boolean().default(false),
			installedAt: t.timestamp().nullable(),
			openedInstalledAt: t.timestamp().nullable(),
			pushPermission: t.string(12).nullable(),
			fcmToken: t.text().nullable(),
			pushOffAt: t.timestamp().nullable(),
			pushOffReason: t.string(30).nullable(),
			installTries: t.json().nullable(),
			firstSeenAt: t.timestamp(),
			lastSeenAt: t.timestamp(),
			createdAt: t.timestamp().default(t.sql`clock_timestamp()`),
			updatedAt: t.timestamp().default(t.sql`clock_timestamp()`),
		}),
		(t) => [
			t.unique(["userId", "deviceKey"], {
				name: "devices_user_device_key_idx",
			}),
			t.unique(["fcmToken"], {
				name: "devices_fcm_token_live_idx",
				where: "fcm_token IS NOT NULL AND push_off_at IS NULL",
			}),
		],
	);

	await db.changeTable("users", (t) => ({
		asks: t.add(t.json().nullable()),
	}));
});

// Every live `push_devices` row becomes a device under the key `legacy-<id>`,
// which no cookie ever carries, so it never counts as "this device"; its push
// address keeps reaching the person until the phone reports under its real
// key and takes the address over. `push_devices` stays, written by nothing.
change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(
		`INSERT INTO devices (
				id, user_id, device_key, platform, is_standalone, installed_at, opened_installed_at,
				push_permission, fcm_token, first_seen_at, last_seen_at, created_at, updated_at
			)
			SELECT p.id, p.user_id, 'legacy-' || p.id,
				CASE WHEN p.platform IN ('ios', 'android') THEN p.platform ELSE 'desktop' END,
				false, p.pwa_installed_at, p.pwa_last_launched_at,
				'granted', p.fcm_token, p.created_at, p.last_seen_at, p.created_at, p.updated_at
			FROM push_devices p
			WHERE p.uninstalled_at IS NULL
			ON CONFLICT DO NOTHING`,
	);
});
