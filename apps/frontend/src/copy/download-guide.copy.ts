import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import type { PlanFile } from "@connected-repo/zod-schemas/kosh/statements.zod";

/**
 * Which files to download from a broker, and where its site keeps them —
 * shown beside the upload area, and named in "What Kosh still needs". Only
 * brokers whose own files Kosh reads have a guide.
 */

interface Report {
	/** Which of Kosh's files it is. */
	kind: PlanFile;
	/** The file, as the broker names it. */
	name: string;
	/** Where it is on the broker's site. */
	where: string;
	/** How much of it to download. */
	range: string;
	/** What Kosh takes from it. */
	why: string;
	/** Needed only by some: said beside the name. */
	only?: string;
}

interface Guide {
	toggle: string;
	intro: string;
	reports: Report[];
	notes: string[];
	notNeeded: string;
	/** The broker's site remembers the dates chosen last time. */
	datesKept: string;
}

export const DOWNLOAD_GUIDE: Partial<Record<Broker, Guide>> = {
	zerodha: {
		toggle: "Which Zerodha files, and where to find them",
		intro: "Sign in to Zerodha Console (console.zerodha.com) and download these. Upload the files as they are — XLSX or CSV — all together or one by one, in any order.",
		reports: [
			{
				kind: "tradebook",
				name: "Tradebook",
				where: "Reports → Tradebook, segment Equity",
				range: "Every financial year since the account opened, one year per file",
				why: "Every buy and sell: what you hold and what it cost.",
			},
			{
				kind: "ledger",
				name: "Ledger",
				where: "Funds → Statement, category Equity",
				range: "Every financial year since the account opened, one year per file",
				why: "Money put in and taken out, charges, interest — and F&O’s profit or loss each day.",
			},
			{
				kind: "holdings",
				name: "Holdings",
				where: "Portfolio → Holdings → Download",
				range: "Today’s",
				why: "A check: Kosh compares it with what it worked out and asks only where they differ.",
			},
			{
				kind: "tax_pnl",
				name: "Tax P&L",
				only: "if you trade F&O",
				where: "Reports → Tax P&L",
				range: "Each financial year you traded F&O, one year per file",
				why: "Which contracts made F&O’s result, and its charges by kind. It also lists every sale of shares, which Kosh counts for a year whose tradebook isn’t in yet.",
			},
		],
		notes: [
			"Download XLSX where you can: it says which dates it covers, so a year with nothing in it counts as covered.",
			"Console goes back to April 2017. For older years, ask Zerodha’s support for the tradebook and ledger.",
			"A year missing from the tradebook or the ledger shows up under “What Kosh still needs”.",
		],
		notNeeded: "Not needed: the dividend statement (Kosh counts dividends from what each company announced), the equity P&L (Kosh works it out) and the F&O tradebook.",
		datesKept: "Console keeps the dates you chose last time. Change them before each download.",
	},
};
