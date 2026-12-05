import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";

/**
 * Words for an account's dividends panel: what Kosh counts (the company's
 * announcement, on the ex-date — final), and what a person records of what
 * reached the bank, kept beside it to follow up any difference.
 *
 * Amounts, dates and quantities arrive already formatted (see
 * `modules/account/dividends/dividends.utils.ts`), so this file is words only.
 */

const many = (n: number): string => n.toLocaleString("en-IN");
const dividends = (n: number): string => (n === 1 ? "1 dividend" : `${many(n)} dividends`);

export const DIVIDENDS = {
	/** Names the panel for assistive technology; the page it sits on gives the visible title. */
	label: "Dividends",

	// What this is, before anything else — the one place the rule is said.
	lead: {
		why: "A dividend is paid straight to the bank, not to the broker, so no statement shows it. Kosh works each one out from the company’s announcement and the shares held going into the ex-date (the day the share stopped carrying the dividend).",
		/** For someone who can record, and for someone who can only look. */
		rule: (canAnswer: boolean): string =>
			canAnswer
				? "Returns count what the company announced, on the ex-date. What reached the bank is your own record, kept to follow up any difference — tax deducted at source, or a payment that never came."
				: "Returns count what the company announced, on the ex-date. What reached the bank is a record kept by whoever can edit this account, to follow up any difference — tax deducted at source, or a payment that never came.",
	},

	// The summary
	summary: {
		counted: "Counted in returns",
		countedHint: (count: number): string => `${dividends(count)}, as announced`,
		received: "Reached the bank",
		receivedHint: (count: number, of: number): string => `${many(count)} of ${many(of)} recorded`,
		open: "Not recorded yet",
		openCount: many,
		openHint: (total: string): string => `${total} announced`,
		openNone: "Every one is recorded",
		followUp: "To follow up",
		followUpHint: (count: number): string =>
			count === 1
				? "1 hasn’t come, or a different amount reached the bank"
				: `${many(count)} haven’t come, or a different amount reached the bank`,
		followUpNone: "Nothing to follow up",
		markAll: (count: number, total: string): string =>
			count === 1
				? `Mark it as arrived as announced · ${total}`
				: `Mark all ${many(count)} as arrived as announced · ${total}`,
		markAllHint: (count: number): string =>
			count === 1
				? "Records the announced amount for the one not recorded yet. Add the day or the bank’s reference later."
				: "Records the announced amount for each one not recorded yet. Add days or the bank’s references later, one at a time.",
	},
	/** Who can record, for someone who cannot. */
	whoCanRecord: "Someone who can edit this account can record what reached the bank.",

	// The list
	list: {
		title: "Every dividend",
		subtitle: "Newest first, by financial year (April to March) of the ex-date",
		year: (label: string): string => `FY ${label}`,
		count: dividends,
		open: (count: number): string => `${many(count)} not recorded`,
		followUp: (count: number): string => `${many(count)} to follow up`,
		/** Read out with a year's heading, where the total is otherwise a bare figure. */
		yearTotal: (total: string): string => `${total} counted`,
	},

	// One dividend
	state: {
		open: "Not recorded",
		received: "Reached the bank",
		missing: "Hasn’t come",
	} satisfies Record<Dividend["state"], string>,
	exDate: (date: string): string => `Ex-date ${date}`,
	shares: (quantity: string, perShare: string, one: boolean): string =>
		`${quantity} ${one ? "share" : "shares"} × ${perShare}`,
	/** A REIT's or InvIT's payment that is partly the unitholder's own capital coming back. */
	capitalBack: (amount: string): string => `${amount} of it is capital paid back, not income`,
	byHand: "Added by hand",
	notCounted: "Not counted in returns",
	announcement: (words: string): string => `The exchange’s words: “${words}”`,

	// What reached the bank, under a dividend that has it recorded (after its amount)
	receipt: {
		arrived: (date: string): string => `arrived ${date}`,
		arrivedNoDay: "arrived, day not recorded",
		reference: (reference: string): string => `bank ref ${reference}`,
		/** After the size of the difference. */
		less: "less than announced",
		more: "more than announced",
	},

	// What can be done about one
	act: {
		menu: (name: string, date: string): string => `Options for ${name}, ex-date ${date}`,
		record: "Record",
		recordLabel: (name: string, date: string): string =>
			`Record what reached the bank from ${name}, ex-date ${date}`,
		change: "Change",
		changeLabel: (name: string, date: string): string =>
			`Change what was recorded for ${name}, ex-date ${date}`,
		recordFull: "Record what reached the bank",
		changeFull: "Change what was recorded",
		recordHint: "The amount, the day, and the bank’s reference.",
		asAnnounced: (amount: string): string => `Arrived as announced · ${amount}`,
		asAnnouncedHint: "Records the announced amount. Add the day later if you like.",
		missing: "It hasn’t come",
		missingHint: "Marks it to follow up. Returns still count it.",
		clear: "Clear what was recorded",
		clearHint: "Back to not recorded.",
		undo: "Undo",
		done: "Done",
	},

	// "What reached the bank"
	dialog: {
		title: "What reached the bank",
		subtitle: (name: string, date: string): string => `${name} · ex-date ${date}`,
		subtitleAdded: (name: string): string => `${name} · added by hand`,
		countedTitle: "What returns count",
		working: (sentence: string, amount: string): string => `${sentence} = ${amount}`,
		countedOn: (date: string): string =>
			`On the ex-date, ${date}. This stays as it is, whatever you record.`,
		amountLabel: "Amount that reached the bank",
		amountHelper: "As the bank shows it, after any tax deducted at source.",
		/** After the size of the difference, while typing. */
		lessThan: (counted: string): string => `less than announced. Returns still count ${counted}.`,
		moreThan: (counted: string): string => `more than announced. Returns still count ${counted}.`,
		amountInvalid: "Enter an amount in rupees, like 6420 or 6420.50.",
		amountZero: "If nothing arrived, choose “It hasn’t come” instead.",
		dateLabel: "The day it reached the bank",
		dateHelper: (exDate: string): string => `On or after the ex-date, ${exDate}.`,
		dateMissing: "Choose the day it reached the bank.",
		referenceLabel: "Bank’s transaction id (optional)",
		referenceHelper: "From the bank statement or message, to trace it later.",
		save: "Save",
		cancel: "Cancel",
		failed: "Couldn’t save that. Nothing was changed.",
	},

	// What just happened
	snack: {
		allArrived: (count: number, total: string | null): string =>
			count === 0
				? "Nothing was left to record — every one had been recorded already"
				: total === null
					? `${dividends(count)} recorded as arrived as announced`
					: `${dividends(count)} recorded as arrived as announced · ${total}`,
		arrived: (name: string, amount: string): string => `${name}: ${amount} recorded as arrived`,
		alreadyRecorded: (name: string): string => `The ${name} dividend had been recorded already`,
		recorded: (name: string, amount: string, date: string): string =>
			`${name}: ${amount} reached the bank ${date} — recorded`,
		missing: (name: string): string => `The ${name} dividend is marked to follow up`,
		cleared: (name: string): string => `Cleared what was recorded for ${name}`,
		undone: "Undone — back to not recorded",
		undoneAll: (count: number): string => `Undone — ${dividends(count)} back to not recorded`,
		undoneSome: (failed: number): string =>
			failed === 1
				? "Couldn’t undo 1 of them. It is still recorded."
				: `Couldn’t undo ${many(failed)} of them. They are still recorded.`,
	},

	// When it goes wrong
	markFailed: "Couldn’t record that. Nothing was changed.",
	missingFailed: "Couldn’t save that. Nothing was changed.",
	clearFailed: "Couldn’t clear that. Nothing was changed.",
	undoFailed: "Couldn’t undo that.",
	loadFailed: "Couldn’t load the dividends.",
	retry: "Try again",

	// Nothing at all
	none: {
		title: "No dividends on this account yet",
		body: "They appear here when a share held in it pays one.",
	},
} as const;
