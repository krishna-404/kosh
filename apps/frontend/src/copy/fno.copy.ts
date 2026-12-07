import type { ChargeType } from "@connected-repo/zod-schemas/enums.zod";

/**
 * Words for F&O, which Kosh keeps apart from shares: the card on the Overview
 * and on an account's Returns tab. Amounts arrive formatted; this file is
 * words only.
 */

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export const FNO = {
	title: "F&O trading",
	subtitle: "Kept apart from your shares: their return and their comparison with your baseline leave F&O out.",
	/** The answer first, after charges. */
	made: "F&O made",
	lost: "F&O lost",
	level: "F&O came out level",
	afterCharges: "after charges",
	/** When the period is shorter than F&O's whole history. */
	allTime: (amount: string, since: string): string => `${amount} since ${since}`,
	noneInPeriod: "No F&O in this period.",

	yearsTitle: "By financial year",
	year: (year: string): string => `FY ${year}`,
	days: (n: number): string => `${n.toLocaleString("en-IN")} ${plural(n, "day", "days")} traded`,
	/** From the Tax P&L, under a year: "Options −₹75,329 · Charges ₹23,058". */
	options: "Options",
	futures: "Futures",
	charges: "Charges",
	soFar: (date: string): string => `to ${date}`,
	/** The ledger and the Tax P&L disagree for the year. */
	disagrees: "The Tax P&L and the ledger don’t add up to the same — one of them may be missing lines.",
	noDetail: "Upload this year’s Tax P&L to see which contracts made it up.",
	/** A year at a broker with no tax report Kosh reads (Dhan). */
	ledgerOnly: "From the ledger: the broker gives no report of which contracts made it up.",

	onWhatTitle: "On what",
	onWhatNote: "Profit or loss on each underlying’s contracts, before charges — from the Tax P&L.",
	contracts: (n: number): string => `${n.toLocaleString("en-IN")} ${plural(n, "contract", "contracts")}`,
	showAll: (n: number): string => `Show all ${n}`,
	showFewer: "Show fewer",
	chargesTitle: "What F&O trading cost",
	chargeKinds: {
		brokerage: "Brokerage",
		stt: "STT",
		exchange_txn: "Exchange fees",
		gst: "GST",
		stamp_duty: "Stamp duty",
		sebi_fee: "SEBI fee",
		ipft: "IPFT",
		clearing: "Clearing",
		dp_charge: "DP charges",
		amc: "Demat AMC",
		other: "Other charges",
	} satisfies Record<ChargeType, string>,

	/** Shares and F&O added up — only when the person turns it on. */
	together: "Show shares and F&O together",
	sharesMade: "Shares",
	fnoMade: "F&O",
	bothMade: "Together",
	togetherNote: "Added in rupees only. A single return for both would mislead: F&O money is margin, not an amount invested.",

	loadFailed: "Couldn’t load F&O.",
} as const;
