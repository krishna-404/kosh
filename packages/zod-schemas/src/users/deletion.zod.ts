import { z } from "zod";

/** Days between asking to delete a login and Kosh carrying it out. Signing in again in between cancels. */
export const DELETION_GRACE_DAYS = 30;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

/** An account only this person owns: deleted with them, ledger and all. */
export const soleAccountZod = z.object({
	id: z.string(),
	label: z.string(),
	holderName: z.string(),
	/** Other people who can see it today and will lose it. */
	others: z.number().int(),
});
export type SoleAccount = z.infer<typeof soleAccountZod>;

/** Where a deletion stands, and what it would take with it. */
export const deletionStateZod = z.object({
	requestedAt: z.number().nullable(),
	/** When the login and the accounts below go, while a request stands. */
	purgeAt: z.number().nullable(),
	soleAccounts: z.array(soleAccountZod),
});
export type DeletionState = z.infer<typeof deletionStateZod>;

/** Typing their own email address confirms it. */
export const deletionRequestInputZod = z.object({ confirmEmail: z.string().trim() });
