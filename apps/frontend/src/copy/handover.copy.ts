/**
 * Words for handing an account, or all of someone's accounts, over to
 * another person in Kosh: the offer, its answer, and the offer while it waits.
 */

/** "Anil · Zerodha", or "all of Anil’s accounts". */
export const handoverWhat = (target: { kind: "account" | "holder"; label: string }): string =>
	target.kind === "account" ? target.label : `all of ${target.label}’s accounts`;

export const HANDOVER = {
	menu: "Hand over…",
	menuHint: "Make someone else the owner",
	title: (what: string) => `Hand over ${what}`,
	lead: "They become an owner, with everything an owner can do. Everyone else keeps what they have. Nothing changes until they accept.",
	email: "Their email in Kosh",
	emailHint: "They need to have signed in to Kosh once.",
	emailMissing: "An email is needed.",
	afterLabel: "And you?",
	stepOff: "Step off",
	stepOffHint: "It stops showing in Kosh for you.",
	keepView: "Keep view",
	keepViewHint: "You can still see it, but not change or share it.",
	submit: "Offer it",
	cancel: "Cancel",
	failed: "Couldn’t send the offer. Try again.",
	offered: (name: string) => `Offered to ${name}. They’ll be told.`,

	/** The offer while it waits, in the dialog and on Accounts. */
	waiting: (what: string, name: string) => `You offered ${what} to ${name}. It waits for them to accept.`,
	takeBack: "Take it back",
	takenBack: "Offer taken back",
	takeBackFailed: "Couldn’t take the offer back. Try again.",

	/** The person it is for, on "Shared with you". */
	incomingTitle: (from: string, what: string) => `${from} wants to hand over ${what} to you`,
	incomingStepOff: (from: string) => `You’d become an owner, and ${from} would step off.`,
	incomingKeepView: (from: string) => `You’d become an owner, and ${from} would keep view.`,
	expires: (date: string) => `Open until ${date}.`,
	accept: "Accept",
	decline: "Decline",
	accepted: (what: string) => `${what} is yours now`,
	declined: "Declined",
	answerFailed: "Couldn’t answer the offer. Try again.",
} as const;
