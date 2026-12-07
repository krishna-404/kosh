import type { NotificationChannel, NotificationKind } from "@connected-repo/zod-schemas/notifications/notifications";

/** The words of the notification settings and the "Get notified" offer. */
export const NOTIFICATIONS_COPY = {
	pageTitle: "What Kosh tells you",
	pageSubtitle: "Choose how each kind of message reaches you. None of them ever shows an amount.",
	kinds: {
		access_shared: { title: "Something shared with you", body: "An account, or all of a person’s accounts." },
		access_changed: { title: "Your access changed", body: "A new level, or access removed. Always in the bell." },
		questions_waiting: {
			title: "Questions to answer",
			body: "A statement went in and Kosh needs an editor’s answer. Always in the bell.",
		},
		statement_added: { title: "A statement was added", body: "Someone else added one to an account you see." },
		upload_undone: { title: "An upload was undone", body: "Someone else took one back out of an account you see." },
		broker_login_ended: {
			title: "A broker login ran out",
			body: "Kosh can’t read an account you own until you log in to its broker again. Always in the bell.",
		},
		team_alert: {
			title: "A data source stopped working",
			body: "Prices, corporate actions, fund prices or a broker’s API, as soon as one fails twice running.",
		},
		team_digest: {
			title: "What waits on Kosh’s team",
			body: "Once a day, while anything needs a superadmin: actions to review, sources failing, prices missing.",
		},
	} satisfies Record<NotificationKind, { title: string; body: string }>,
	channels: { inApp: "Bell", push: "Push", email: "Email" } satisfies Record<NotificationChannel, string>,
	alwaysOn: "Always on",
	saved: "Saved.",
	failed: "Couldn’t save that. Try again.",
	loadFailed: "Couldn’t load your choices.",
	retry: "Try again",
	emailRow: "Email",
	emailOn: "Kosh emails you what each message is set to send.",
	emailOff: "Off. Nothing reaches your inbox but sign-in emails.",
	chooseRow: "Choose for each kind of message",
	chooseBody: "Bell, push or email, one by one.",
	choose: "Choose",
	getNotified: "Get notified",
	getNotifiedEmail: "Get notified by email",
	getNotifiedEmailToo: "Get notified by email too",
	pushTurnedOn: "Notifications are on for this device.",
	emailTurnedOn: "Kosh will email you too.",
} as const;
