import { z } from "zod";

/**
 * Which ways one message goes out, for one person (ported from MyPropInfo's
 * notification matrix). Pure: the server asks which channels a kind goes out
 * on; the settings page shows and changes the same choices.
 *
 * Like every Kosh message, none of these carries an amount: who did what, to
 * which account, and where to look.
 */
export const NOTIFICATION_KINDS = [
	// Someone shared an account, or all of a person's accounts, with you.
	"access_shared",
	// Your access to an account changed: a new level, or it was removed.
	"access_changed",
	// Another person added a statement to an account you can see.
	"statement_added",
	// A statement went in and Kosh has questions only an editor can answer.
	"questions_waiting",
	// Another person took an upload back out of an account you can see.
	"upload_undone",
	// A broker login you own ran out: log in again so Kosh keeps reading the account.
	"broker_login_ended",
	// Kosh's team only: a data source Kosh depends on stopped working.
	"team_alert",
	// Kosh's team only: once a day, everything waiting on the team.
	"team_digest",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const notificationKindZod = z.enum(NOTIFICATION_KINDS);

export const NOTIFICATION_CHANNELS = ["inApp", "push", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export interface Channels {
	inApp: boolean;
	push: boolean;
	email: boolean;
}

const channelsZod = z
	.object({ inApp: z.boolean(), push: z.boolean(), email: z.boolean() })
	.partial()
	.strict();

/**
 * The person's choices, per kind: any channel on or off; absent means the
 * default. Kept per account (`users.notification_prefs`), so they follow the
 * person to every device.
 */
export const notificationPreferencesZod = z
	.object(
		Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, channelsZod.optional()])) as Record<
			NotificationKind,
			z.ZodOptional<typeof channelsZod>
		>,
	)
	.strict();

export type NotificationPreferences = Partial<Record<NotificationKind, Partial<Channels>>>;

/**
 * The defaults, quiet on purpose: a push only for what needs you soon
 * (something shared with you, your access changed, questions to answer, a
 * broker login to renew); email only where the app may not be installed yet
 * (a share) or where nothing else would show a login ran out. Everything
 * else is in the app only. Every channel of every kind can be switched.
 */
export const DEFAULT_CHANNELS: Record<NotificationKind, Channels> = {
	access_shared: { inApp: true, push: true, email: true },
	access_changed: { inApp: true, push: true, email: false },
	statement_added: { inApp: true, push: false, email: false },
	questions_waiting: { inApp: true, push: true, email: false },
	upload_undone: { inApp: true, push: false, email: false },
	broker_login_ended: { inApp: true, push: true, email: true },
	team_alert: { inApp: true, push: true, email: true },
	team_digest: { inApp: true, push: false, email: true },
};

/** Sent only to Kosh's superadmins, about Kosh itself — never about anyone's money. */
export const TEAM_KINDS: ReadonlySet<NotificationKind> = new Set(["team_alert", "team_digest"]);

/** In the app whatever the person chooses: a change to their own access, and what waits on them (questions, a login to renew). */
export const ALWAYS_IN_APP: ReadonlySet<NotificationKind> = new Set([
	"access_changed",
	"questions_waiting",
	"broker_login_ended",
]);

/**
 * The channels one message goes out on: the person's choice for that kind,
 * else the default. Push needs a device with a live push address. A share's
 * default email goes only when the person has no such device; one they turned
 * on themselves always goes.
 */
export function channelsFor(
	kind: NotificationKind,
	preferences: NotificationPreferences | null | undefined,
	hasPushDevice: boolean,
): Channels {
	const chosen = preferences?.[kind] ?? {};
	const defaults = DEFAULT_CHANNELS[kind];
	const emailDefault = kind === "access_shared" ? defaults.email && !hasPushDevice : defaults.email;
	return {
		inApp: ALWAYS_IN_APP.has(kind) ? true : (chosen.inApp ?? defaults.inApp),
		push: (chosen.push ?? defaults.push) && hasPushDevice,
		email: chosen.email ?? emailDefault,
	};
}

export const isSilent = (channels: Channels): boolean => !channels.inApp && !channels.push && !channels.email;

/** Whether a switch on the settings page is fixed on. */
export const isLocked = (kind: NotificationKind, channel: NotificationChannel): boolean =>
	channel === "inApp" && ALWAYS_IN_APP.has(kind);

/** What the settings page shows for one switch: the person's choice, else the default. */
export function isChannelOn(
	preferences: NotificationPreferences | null | undefined,
	kind: NotificationKind,
	channel: NotificationChannel,
): boolean {
	if (isLocked(kind, channel)) return true;
	return preferences?.[kind]?.[channel] ?? DEFAULT_CHANNELS[kind][channel];
}

/** The preferences with one switch moved; a locked one never changes. */
export function withChannel(
	preferences: NotificationPreferences,
	kind: NotificationKind,
	channel: NotificationChannel,
	isOn: boolean,
): NotificationPreferences {
	if (isLocked(kind, channel)) return preferences;
	return { ...preferences, [kind]: { ...preferences[kind], [channel]: isOn } };
}

/** Every email on or off at once (the "Email" switch on the settings card). */
export const withAllEmail = (preferences: NotificationPreferences, isOn: boolean): NotificationPreferences =>
	NOTIFICATION_KINDS.reduce((next, kind) => withChannel(next, kind, "email", isOn), preferences);

/** Whether any kind emails: the one "Email" switch reads on. */
export const anyEmailOn = (preferences: NotificationPreferences | null | undefined): boolean =>
	NOTIFICATION_KINDS.some((kind) => isChannelOn(preferences, kind, "email"));
