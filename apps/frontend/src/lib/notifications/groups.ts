import type { NotificationKind } from "@connected-repo/zod-schemas/notifications/notifications";

/** The kinds on the settings page, grouped as a person thinks of them. */
export const NOTIFICATION_GROUPS: ReadonlyArray<{
	title: string;
	kinds: readonly NotificationKind[];
	/** Shown only to Kosh's superadmins, the only people sent these. */
	team?: boolean;
}> = [
	{ title: "Your access", kinds: ["access_shared", "access_changed"] },
	{ title: "Accounts you see", kinds: ["questions_waiting", "statement_added", "upload_undone", "broker_login_ended"] },
	{ title: "Kosh’s team", kinds: ["team_alert", "team_digest"], team: true },
];
