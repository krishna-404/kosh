import type { Broker } from "@connected-repo/zod-schemas/enums.zod";

/**
 * Which files to download from a broker, and where its site keeps them —
 * shown beside the upload area. Only brokers whose own files Kosh reads have
 * a guide.
 */

interface Report {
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
}

export const DOWNLOAD_GUIDE: Partial<Record<Broker, Guide>> = {
	zerodha: {
		toggle: "Which Zerodha files, and where to find them",
		intro: "Sign in to Zerodha Console (console.zerodha.com) and download these. Upload the files as they are — XLSX or CSV — all together or one by one, in any order.",
		reports: [
			{
				name: "Tradebook",
				where: "Reports → Tradebook, segment Equity",
				range: "Every financial year since the account opened, one year per file",
				why: "Every buy and sell: what you hold and what it cost.",
			},
			{
				name: "Ledger",
				where: "Funds → Statement, category Equity",
				range: "Every financial year since the account opened, one year per file",
				why: "Money put in and taken out, charges, interest — and F&O’s profit or loss each day.",
			},
			{
				name: "Holdings",
				where: "Portfolio → Holdings → Download",
				range: "Today’s",
				why: "A check: Kosh compares it with what it worked out and asks only where they differ.",
			},
			{
				name: "Tax P&L",
				only: "if you trade F&O",
				where: "Reports → Tax P&L",
				range: "Each financial year you traded F&O, one year per file",
				why: "Which contracts made F&O’s result, and its charges by kind. Without it Kosh still shows F&O’s result from the ledger.",
			},
		],
		notes: [
			"Console goes back to April 2017. For older years, ask Zerodha’s support for the tradebook and ledger.",
			"A year missing from the tradebook or the ledger shows up under “How complete the history is”.",
		],
		notNeeded: "Not needed: the dividend statement (Kosh counts dividends from what each company announced), the equity P&L (Kosh works it out) and the F&O tradebook.",
	},
};
