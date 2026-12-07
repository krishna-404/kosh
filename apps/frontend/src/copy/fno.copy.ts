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
	/** F&O chosen in the header with equity and commodity. */
	subtitleCounted: "Counted in your return above, as your statements show it.",
	/** The answer first, after charges. */
	made: "F&O made",
	lost: "F&O lost",
	level: "F&O came out level",
	/** The period holds no F&O at all. */
	noneTraded: "No F&O traded in this period",
	afterCharges: "after charges",
	/** When the period is shorter than F&O's whole history: "Since 1 Jan 2020 it lost ₹9,05,985". */
	allTime: (made: boolean, amount: string, since: string): string =>
		`Since ${since} it ${made ? "made" : "lost"} ${amount}`,
	noneInPeriod: "No F&O in this period.",

	yearsTitle: "By financial year",
	year: (year: string): string => `FY ${year}`,
	/** The period takes only part of a year: "from 7 Dec 2025", "to 3 Mar 2026". */
	partFrom: (date: string): string => `from ${date}`,
	partTo: (date: string): string => `to ${date}`,
	/** Before a part year's Tax P&L figures, which cover the whole year. */
	wholeYear: "Whole year:",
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
	/** "Profit or loss on each underlying’s contracts, before charges, from the Tax P&L for FY 2023-24 to FY 2024-25." */
	onWhatNote: (first: string, last: string): string =>
		`Profit or loss on each underlying’s contracts, before charges, from the Tax P&L for ${
			first === last ? `FY ${first}` : `FY ${first} to FY ${last}`
		}.`,
	/** When the period takes only part of one of those years. */
	wholeYears: "The Tax P&L doesn’t say which day each contract closed, so these are whole years.",
	contracts: (n: number): string => `${n.toLocaleString("en-IN")} ${plural(n, "contract", "contracts")}`,
	showAll: (n: number): string => `Show all ${n}`,
	showFewer: "Show fewer",
	chargesTitle: "What F&O trading cost",
	/** "From the Tax P&L for FY 2024-25." */
	chargesNote: (first: string, last: string): string =>
		`From the Tax P&L for ${first === last ? `FY ${first}` : `FY ${first} to FY ${last}`}.`,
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

	/** Shares and F&O added up: only when F&O is chosen in the header beside one kind only. */
	sharesMade: "Shares",
	fnoMade: "F&O",
	bothMade: "Together",
	togetherNote: "Added in rupees only. A single return for both would mislead: F&O money is margin, not an amount invested.",

	loadFailed: "Couldn’t load F&O.",
} as const;
