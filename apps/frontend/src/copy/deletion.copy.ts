import { DELETION_GRACE_DAYS } from "@connected-repo/zod-schemas/users/deletion.zod";

/** Words for deleting one's Kosh login (Profile). */
export const DELETION = {
	title: "Delete your Kosh login",
	lead: `Kosh signs you out everywhere and deletes your login ${DELETION_GRACE_DAYS} days later. Signing in again before then keeps everything as it is.`,
	open: "Delete my login…",
	dialogTitle: "Delete your Kosh login?",
	willGo: "These accounts only you own go with it, every statement and figure in them:",
	othersLose: (n: number) =>
		n === 1 ? "1 other person can see it and will lose it." : `${n} other people can see it and will lose it.`,
	nothingGoes:
		"Every account you can see is also owned by someone else, so they all stay. Only your login goes.",
	sharedStay: "Accounts someone else also owns stay, with them.",
	confirmLabel: "Type your email address to confirm",
	confirm: "Delete my login",
	cancel: "Keep it",
	mismatch: "That isn’t the address you sign in with.",
	failed: "Couldn’t ask for the deletion. Try again.",
	loadFailed: "Couldn’t check what would be deleted.",
} as const;
