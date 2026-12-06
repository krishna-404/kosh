/**
 * The short notes behind the ⓘ buttons: what one figure or word means, in one
 * to three plain sentences. One place, so the same thing is explained the
 * same way wherever it appears. Amounts arrive already formatted.
 *
 * An ⓘ goes only where a person would ask "what is this?" — not on every label.
 * `ask` is the button's name when "What is <title>?" would read badly.
 */

/** "What is Price gains?" — the button's name for a screen reader. */
export const whatIs = (name: string): string => `What is ${name}?`;

export const INFO = {
	// ─── Returns ─────────────────────────────────────────────────────────
	xirr: {
		title: "Yearly return",
		body: "How fast your money grew each year, counting when each rupee went in and came out. It’s the same kind of number as a fixed deposit’s rate. Also called XIRR.",
	},
	growth: {
		title: "Growth so far",
		body: "With less than a year of history, a yearly rate would mislead. This is how much the money has grown in total.",
	},
	valueToday: {
		title: "Value today",
		body: "What everything is worth at today’s prices: the shares and funds held, plus any cash in the accounts.",
	},
	sameMoney: {
		title: "Same money in NIFTY 50",
		ask: "What is this comparison?",
		body: "What you’d have if every rupee had gone into NIFTY 50 instead, on the same days, and come out on the same days.",
	},
	vsNifty: {
		title: "vs NIFTY 50",
		body: "How much better or worse this did each year than the same money in NIFTY 50. +2 pts means 2% a year better.",
	},
	effect: {
		title: "Effect in rupees",
		body: "How many rupees more (or less) you have than if the same money had gone into NIFTY 50 on the same days.",
	},
	fundFee: {
		title: "After the fund manager’s fee",
		ask: "What does after the fund manager’s fee mean?",
		body: "The fee paid to the manager from outside the account is taken off, so every return here is what you really kept.",
	},

	// ─── How the money moved ─────────────────────────────────────────────
	made: {
		title: "What you made",
		ask: "How is what you made worked out?",
		body: (sum: string): string => `What came back plus what it’s worth today, minus what went in: ${sum}.`,
	},
	takenOut: {
		title: "Taken out",
		body: "Money that left the accounts: withdrawals to the bank, and dividends, which companies pay straight to your bank.",
		bodyNoDividends: "Money that left the accounts for the bank.",
		bodyDividends: (dividends: string): string =>
			`Money that left the accounts: withdrawals to the bank, and ${dividends} of dividends, which companies pay straight to your bank.`,
	},
	priceGains: {
		title: "Price gains",
		body: "How much prices rose (or fell) on what you held and sold, before fees.",
	},
	dividends: {
		title: "Dividends",
		body: "What companies paid out on the shares held. Each counts as the company announced it, on the day the share stopped carrying it.",
	},
	interest: {
		title: "Interest",
		body: "Interest the broker paid on cash in the account.",
	},
	fees: {
		title: "Fees and charges",
		body: "Brokerage, taxes like STT and GST, exchange fees and demat charges.",
	},

	// ─── Trading costs ───────────────────────────────────────────────────
	estimated: {
		title: "≈ Estimated",
		ask: "What does ≈ mean?",
		body: "Your broker sent one bill for the day without a breakdown. Kosh splits it using the official tax rates; the rest is brokerage. The total is exactly the bill.",
	},

	// ─── Risk ────────────────────────────────────────────────────────────
	twr: {
		title: "Return of the investments",
		body: "How the shares and funds themselves did, ignoring when you added or took out money. If it differs from your yearly return, timing made the difference.",
	},
	volatility: {
		title: "Ups and downs",
		body: "How much the value swings, as a yearly figure. Higher means a bumpier ride.",
	},
	sharpe: {
		title: "Reward for the risk",
		body: "Return above a safe savings rate, for each unit of ups and downs. Above 1 is good; below 0 means safe savings did better. Also called the Sharpe ratio.",
	},
	sortino: {
		title: "Reward for the falls",
		body: "Like reward for the risk, but counting only the falls — the swings that hurt. Also called the Sortino ratio.",
	},
	maxDrawdown: {
		title: "Biggest fall",
		body: "The largest drop from a high to the low that came after it.",
		bodyDates: (peak: string, trough: string): string =>
			`The largest drop from a high to the low that came after it: from ${peak} to ${trough}.`,
	},

	// ─── Splits, bonuses, mergers and dividends ──────────────────────────
	beingChecked: {
		title: "Being checked",
		ask: "What does being checked mean?",
		body: "Kosh is confirming this with the exchange. It isn’t counted until it’s confirmed, usually within a few days. There’s nothing you need to do.",
	},
	dividendsCounted: {
		title: "How dividends are counted",
		ask: "How are dividends counted?",
		body: "Dividends go straight to your bank, so no statement shows them. Kosh counts what the company announced for the shares you held. What reached the bank is your own record, to spot anything that didn’t arrive.",
	},
	bestGuess: {
		title: "Best guess",
		ask: "What is Kosh’s best guess?",
		body: "Until a question is answered, Kosh treats the line the most likely way. Answering may move the return slightly.",
	},
} as const;
