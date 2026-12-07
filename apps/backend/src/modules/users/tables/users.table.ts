import { BaseTable } from "@backend/db/base_table";
import {
	userCreatedEventDef,
	userDeletedEventDef,
} from "@backend/events/events.schema";
import { orchidToTbusQueryAdapter } from "@backend/events/events.utils";
import { tbus } from "@backend/events/tbus";
import type { Asks } from "@connected-repo/zod-schemas/device/asks";
import type { NotificationPreferences } from "@connected-repo/zod-schemas/notifications/notifications";
import type { View } from "@connected-repo/zod-schemas/users/view.zod";

export class UserTable extends BaseTable {
	readonly table = "users";

	columns = this.setColumns((t) => ({
		// raw-sql: a column default the database applies (Better Auth inserts users without an id).
		id: t.uuid().primaryKey().default(t.sql`gen_random_uuid()`),
		email: t.string().unique().nullable(),
		emailVerified: t.boolean().default(false),
		phoneNumber: t.string().unique().nullable(),
		phoneNumberVerified: t.boolean().default(false),
		name: t.string(),
		image: t.string().nullable(),
		timezone: t.string().default("Etc/UTC"),
		themeSetting: t.themeSettingEnum(),
		// The device asks answered (push, install): "Not now" holds on every device.
		asks: t.json<Asks>().nullable(),
		// Which ways each kind of message reaches them; absent is the quiet default.
		notificationPrefs: t.json<NotificationPreferences>().nullable(),
		// The benchmark every "ahead of / behind" is against (a benchmark's slug); absent is NIFTY 50.
		baseline: t.string(40).nullable(),
		// The period, the baselines (main first) and the kinds every page shows; absent is the default view.
		view: t.json<View>().nullable(),
		// The no-risk yearly rate Sharpe and Sortino measure against (0.0650 = 6.5%); absent is 6.5%.
		safeRate: t.decimal(6, 4).nullable(),
		// Asked to be deleted at; signing in again clears it (modules/users/services/deletion).
		deletionRequestedAt: t.timestampNumber().nullable(),
		// Carried out at: the login is erased, the row stays for the ledger's history.
		deletedAt: t.timestampNumber().nullable(),
		...t.timestampsAsNumbers(),
	}));

	init() {
		// User creation goes through better-auth's adapter, so we can't
		// wrap the insert with a nested create. `afterCreate` is the
		// integration seam. It fires exactly once per insert.
		this.afterCreate(
			["email", "emailVerified", "id", "name"],
			async (users, queryCtx) => {
				await Promise.all(
					users.map(async (user) => {
						// Publish the user.created event once the email is
						// verified (marketing / onboarding webhook fan-out).
						if (user.email && user.emailVerified) {
							const eventData = {
								userId: user.id,
								email: user.email,
								name: user.name,
							};
							return tbus.publish(userCreatedEventDef.from(eventData), {
								query: orchidToTbusQueryAdapter(queryCtx),
							});
						}
					}),
				);
			},
		);

		// Better-auth account deletion (or admin delete) removes the row here.
		// CASCADE handles devices etc. on our side; the event exists so
		// the Novu subscriber gets deleted too (see
		// user_deleted.notifications.user.ts). Fires inside the same
		// transaction as the delete so a failed publish rolls the delete back.
		this.afterDelete(["id"], async (users, queryCtx) => {
			await Promise.all(
				users.map((user) =>
					tbus.publish(userDeletedEventDef.from({ userId: user.id }), {
						query: orchidToTbusQueryAdapter(queryCtx),
					}),
				),
			);
		});
	}
}
