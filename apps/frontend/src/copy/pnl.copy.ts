import type { Note } from "./info.copy";

/**
 * Words for the Profit and loss page: what the money made or lost over the
 * header's period, and where — sales, what is still held, dividends, charges;
 * by sector and by script. Amounts arrive formatted ("+₹4,000", "₹8,250").
 */
export const PNL = {
	subtitle: "Where your money was made, and where it was lost.",
	/** The headline: "You made ₹8,250", "You lost ₹2,100". */
	made: (amount: string): string => `You made ${amount}`,
	lost: (amount: string): string => `You lost ${amount}`,
	level: "You neither made nor lost money",
	/** After the headline over the whole history (otherwise "since 31 Dec 2024"). */
	allHistory: "since your statements begin",
	partsTitle: "What made it up",
	/** The last line, under the parts. */
	inAll: "In all",
	parts: {
		realised: "Shares you sold",
		unrealised: "Shares you still hold",
		dividends: "Dividends",
		interest: "Interest",
		charges: "Charges",
		fno: "F&O",
		other: "Other money in the account",
	},
	captions: {
		realised: "What they sold for, less what they cost",
		unrealised: "How much their value changed",
		dividends: "Paid by companies, straight to your bank",
		interestPaid: "Paid to you by your broker",
		interestCharged: "Charged by your broker",
		charges: "Brokerage, taxes and demat charges",
		fno: "Futures and options, after their charges",
		other: "Not tied to a share, a dividend or a charge",
	},
	/** With one kind alone in the header: "₹50 of charges were paid from your account’s cash, which isn’t counted here." */
	chargesApart: (amount: string): string =>
		`${amount} of charges were paid from your account’s cash, which isn’t counted when only one kind is chosen.`,

	sectorsTitle: "By sector",
	sectorsCaption: "Sales, what’s still held and dividends, biggest loss first",
	notKnown: "Sector not known",
	/** "4 scripts", "1 script". */
	scripts: (count: number): string => (count === 1 ? "1 script" : `${count} scripts`),

	lostTitle: "Where you lost money",
	madeTitle: "Where you made money",
	/** Above both lists: "Biggest first, since 31 Dec 2024". */
	listsCaption: (when: string): string => `Biggest first, ${when}`,
	nothingLost: "Nothing lost money over these days.",
	nothingMade: "Nothing made money over these days.",
	/** A script's line under its name: "+₹4,000 from sales · +₹3,000 on what’s held · ₹300 in dividends". */
	split: {
		sold: (amount: string): string => `${amount} from sales`,
		held: (amount: string): string => `${amount} on what’s held`,
		dividends: (amount: string): string => `${amount} in dividends`,
	},
	/** Under a script whose sale had no buy in the statements. */
	costUnknown: "Some were bought before your statements begin: counted as all made",
	/** "Show all 14". */
	showAll: (count: number): string => `Show all ${count}`,
	showFewer: "Show fewer",

	/** The Overview's link here, beside "How the money moved". */
	seeWhere: "See where you made and lost it",
	empty: {
		title: "Nothing to show yet",
		body: "Upload a tradebook to see where your money was made and lost.",
		action: "Go to accounts",
	},
	loadFailed: "Couldn’t load where you made and lost money. Try again.",
} as const;

/** The notes behind the ⓘ on this page. Each example's sums are checked. */
export const PNL_INFO = {
	realised: {
		title: "Shares you sold",
		body: "What each sale brought in, less what the shares it took cost. The oldest shares go first, as India’s tax rules count a sale.",
		example: [
			"You held 100 shares worth ₹600 each when the period started and sold 40 at ₹700: ₹28,000 less ₹24,000, so you made ₹4,000.",
		],
		how: "A share you already held when the period started costs its price then, so only what it did inside the period counts. One bought inside it costs what you paid.",
	},
	unrealised: {
		title: "Shares you still hold",
		body: "How much the shares you still hold went up or down in value: today’s price against their price when the period started, or what you paid if you bought them inside it.",
		example: ["You kept 60 shares that were ₹600 when the period started and are ₹650 today: you made ₹3,000 on them."],
		how: "Nothing is sold yet, so this can still change.",
	},
	other: {
		title: "Other money in the account",
		body: "Money that came into or left your account’s cash in this period that Kosh hasn’t tied to a share, a dividend, interest or a charge: a statement line still waiting for your answer, or a trade not yet settled when the period ends.",
		how: "It is shown so that the lines add up exactly to what you made or lost.",
	},
} as const satisfies Record<string, Note>;
