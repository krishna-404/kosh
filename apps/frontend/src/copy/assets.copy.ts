import type { AccessLevel } from "@connected-repo/zod-schemas/enums.zod";
import type { AssetEntryKind, AssetKind } from "@connected-repo/zod-schemas/kosh/assets.zod";

/** Words for things a person owns that no broker reports, entered by hand. */
export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
	bond: "Bond",
	gold_bond: "Gold bond",
	fixed_deposit: "Fixed deposit",
	property: "Property",
	other: "Something else",
};

export const ASSETS = {
	/** The fifth choice beside the brokers in "Add an account". */
	choice: "Something else you own",
	kind: "What is it?",
	kindHint: "No broker reports it, so you enter what goes in and out, and what it’s worth now and then.",
	tab: "Entries",
	title: "What you’ve entered",
	subtitle: "Money put in and taken out, and what it was worth. Its return is worked out from these.",
	empty: {
		title: "Nothing entered yet",
		body: "Start with the money you put in, and the day you put it in.",
	},
	add: "Add an entry",
	entryKind: "What happened?",
	entryKinds: {
		in: "Put money in",
		out: "Took money out",
		income: "Interest or rent paid",
		value: "Its value",
	} satisfies Record<AssetEntryKind, string>,
	entryHints: {
		in: "Bought it, or added to it.",
		out: "Sold part or all of it, withdrew, or it matured — its value falls by as much.",
		income: "Paid out to you. Its value stays as it was.",
		value: "What it was worth that day: from a statement, a passbook or your own estimate.",
	} satisfies Record<AssetEntryKind, string>,
	/** In the list: "Put in", "Taken out" … */
	rowKinds: {
		in: "Put in",
		out: "Taken out",
		income: "Paid to you",
		value: "Valued at",
	} satisfies Record<AssetEntryKind, string>,
	date: "On",
	amount: "Amount (₹)",
	amountMissing: "Type an amount.",
	notAmount: "Type an amount in rupees, like 1,20,000 or 6420.50.",
	amountZero: "Money in, out or paid must be more than ₹0.",
	dayMissing: "Pick the day it happened.",
	dayAhead: "That day hasn’t come yet.",
	valueZero: "0 is fine for a value: it’s gone or worth nothing.",
	note: "Note (optional)",
	save: "Save",
	cancel: "Cancel",
	remove: "Remove",
	removed: "Entry removed",
	undo: "Undo",
	saved: "Entry saved",
	failed: "Couldn’t save that. Try again.",
	loadFailed: "Couldn’t load the entries.",
	retry: "Try again",
	by: (name: string): string => `by ${name}`,
	/** Under a holding's name, in place of a market price. */
	valuedOn: (date: string): string => `Value entered ${date}`,
	notValued: "No value entered yet",
	readOnly: "You can see this. Someone who can edit it adds the entries.",
	/** Under the name of something entered by hand: what this level can do with it. */
	levelSentence: {
		view: (ask: string | null): string => `You can see everything here. To add or change an entry, ask ${ask ?? "an owner"}.`,
		edit: (ask: string | null): string => `You can add and remove entries. Sharing is up to ${ask ?? "the owners"}.`,
		owner: (): string => "You can add entries and decide who else sees it.",
	} satisfies Record<AccessLevel, (ask: string | null) => string>,
	whatItIs: "What it is",
} as const;
