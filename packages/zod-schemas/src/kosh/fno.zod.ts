import { z } from "zod";
import { chargeTypeZod } from "../enums.zod.js";
import { scopeZod, spanInputZod } from "./money.zod.js";

// F&O, kept apart from shares. The money is the ledger's: each F&O day's net
// ("Net obligation for Equity F&O"), charges already in it. What made it up —
// each contract's profit or loss and the charges by kind — comes from the
// broker's tax report for that year, when it is in. Amounts are decimal
// strings: + made, − lost.

export const fnoInputZod = z.object({
	scope: scopeZod.default({ kind: "everything" }),
	...spanInputZod.shape,
});

const fnoYearZod = z.object({
	/** "2024-25": India's financial year, April to March. */
	year: z.string(),
	/** The ledger's F&O net for the days of the year inside the window, after charges. */
	net: z.string(),
	/** Days of the year inside the window with an F&O line in the ledger. */
	days: z.number().int(),
	/** The first day counted, when the window starts after the year does; null when it takes the year from its start. */
	partFrom: z.string().nullable(),
	/** The last day counted, when days picked on a chart end before the year does; null otherwise. */
	partTo: z.string().nullable(),
	/**
	 * Some account with F&O that year is at a broker whose tax report Kosh
	 * reads (Zerodha's Tax P&L), so the year's detail can be had by uploading
	 * it. Dhan gives none: its years show the ledger's result alone.
	 */
	reportable: z.boolean(),
	/** From the tax report, when one is in for the year; null otherwise. */
	detail: z
		.object({
			/** The last day the report covers (before 31 March: the year so far). */
			to: z.string(),
			options: z.string(),
			futures: z.string(),
			/** What the year's charges came to, as a positive amount. */
			charges: z.string(),
			/** Options + futures − charges agrees with the ledger's net for the whole year to the rupee. */
			agrees: z.boolean(),
		})
		.nullable(),
});

const fnoUnderlyingZod = z.object({
	/** "NIFTY", "BANKNIFTY", a company's symbol — or "Other" for names Kosh can't read. */
	name: z.string(),
	/** Realised profit or loss on its contracts, before charges. */
	amount: z.string(),
	contracts: z.number().int(),
});

export const fnoZod = z.object({
	scope: z.object({ label: z.string(), accounts: z.number().int() }),
	/** The selection has any F&O at all, in the ledger or a tax report. */
	any: z.boolean(),
	window: z.object({ from: z.string(), to: z.string() }),
	/** F&O's net in the window, after charges: what it added to (+) or took from (−) the money. */
	net: z.string(),
	/** The same since the first F&O line, whatever the window. */
	netAllTime: z.string(),
	first: z.string().nullable(),
	last: z.string().nullable(),
	/** The years the window touches, newest first. */
	years: z.array(fnoYearZod),
	/**
	 * From the tax reports of the years the window touches: best first, worst
	 * last. A report has no day per contract, so a year the window only partly
	 * covers counts whole (`reports.whole` false).
	 */
	underlyings: z.array(fnoUnderlyingZod),
	charges: z.array(z.object({ kind: chargeTypeZod, amount: z.string() })),
	/** The financial years `underlyings` and `charges` come from; null when no report covers the window. */
	reports: z
		.object({ first: z.string(), last: z.string(), whole: z.boolean() })
		.nullable(),
	/** Years in the window with F&O in the ledger but no tax report: what made them up is not known. */
	yearsWithoutDetail: z.array(z.string()),
	/** Accounts in the selection with F&O, each with its all-time net. */
	accounts: z.array(z.object({ id: z.string(), label: z.string(), net: z.string() })),
});
export type Fno = z.infer<typeof fnoZod>;
