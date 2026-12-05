// One row of NSE's corporate-actions feed → what Kosh keeps of it. Pure.
//
// The feed (`/api/corporates-corporateActions?index=equities&from_date&to_date`)
// answers a month at a time for every listed company, each row with its ISIN —
// so actions are matched to shares by ISIN, never by a symbol that can change.

import { qtyRatio } from "./apply.js";
import { parsePurpose } from "./purpose-parser.js";

export interface FeedRow {
	symbol?: string;
	isin?: string;
	series?: string;
	subject?: string;
	exDate?: string;
	recDate?: string;
	comp?: string;
}

export interface ReadAction {
	isin: string | null;
	symbol: string | null;
	actionType: string;
	exDate: string;
	recordDate: string | null;
	/** Shares one share becomes (splits, bonuses); null when no ratio could be read. */
	quantityFactor: number | null;
	amountPerShare: string | null;
	rawText: string;
	confidence: "high" | "low";
}

const MONTHS: Record<string, string> = {
	jan: "01",
	feb: "02",
	mar: "03",
	apr: "04",
	may: "05",
	jun: "06",
	jul: "07",
	aug: "08",
	sep: "09",
	oct: "10",
	nov: "11",
	dec: "12",
};

/** "03-Dec-2024" → "2024-12-03"; anything else → null. */
export function feedDate(text: string | undefined): string | null {
	const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec((text ?? "").trim());
	const month = m && MONTHS[(m[2] as string).toLowerCase()];
	return m && month ? `${m[3]}-${month}-${m[1]}` : null;
}

const QUANTITY_ACTIONS = new Set(["bonus", "split"]);

/** Kinds the purpose parser has no rule for but a reviewer must see. */
const OTHER_KINDS: [RegExp, string][] = [
	[/\bcapital\s+reduction\b/i, "capital_reduction"],
	[/\bconsolidation\b/i, "consolidation"],
	[/\bscheme\s+of\s+arrangement\b|\barrangement\b/i, "arrangement"],
	[/\bdelist/i, "delisting"],
];

/**
 * One announcement → its actions. An announcement can carry several
 * ("Bonus 1:1 And Face Value Split From Rs 10/- To Rs 2/-"): each part is
 * read on its own, so a bonus is never kept while the split beside it is
 * dropped. Parts Kosh has no use for (an AGM, interest on a bond) are left out.
 */
export function readAnnouncement(row: FeedRow): ReadAction[] {
	const whole = (row.subject ?? "").replace(/\s+/g, " ").trim();
	const exDate = feedDate(row.exDate);
	if (!whole || !exDate) return [];
	const isin = (row.isin ?? "").trim().toUpperCase() || null;
	const symbol = (row.symbol ?? "").trim() || null;
	const recordDate = feedDate(row.recDate);

	// A REIT's or InvIT's distribution: one payment per unit, whatever it is
	// made of ("Rs 3.55 Per Unit Consisting Interest - Rs 2.95 …/ Capital
	// Repayment - Re 0.56 …"). The first amount is the whole of it.
	if (/^distribution\b/i.test(whole)) {
		const amount = /r[se]\.?\s*(\d+(?:\.\d+)?)\s*(?:\/\s*-)?\s*per\s+unit/i.exec(whole)?.[1];
		return [
			{
				isin,
				symbol,
				actionType: "dividend",
				exDate,
				recordDate,
				quantityFactor: null,
				amountPerShare: amount ?? null,
				rawText: whole,
				confidence: amount ? "high" : "low",
			},
		];
	}

	// " And " joins actions; so does "/", except in "Rs 10/-".
	const parts = whole
		.split(/\s+and\s+|\/(?!\s*-)/i)
		.map((part) => part.trim())
		.filter(Boolean);

	const actions: ReadAction[] = [];
	const perShare = /per\s+share/i.test(whole);
	for (const rawText of parts) {
		// "Dividend - Rs 19/ Special Dividend - Rs 3 Per Share": the first part
		// lost its "Per Share" to the split, not its meaning.
		const read =
			perShare && /dividend/i.test(rawText) && !/per\s+(share|unit)/i.test(rawText)
				? `${rawText} Per Share`
				: rawText;
		const { parsed, confidence } = parsePurpose(read);
		const base = { isin, symbol, exDate, recordDate, rawText };
		if (!parsed) {
			const other = OTHER_KINDS.find(([re]) => re.test(rawText));
			if (other)
				actions.push({
					...base,
					actionType: other[1],
					quantityFactor: null,
					amountPerShare: null,
					confidence: "low",
				});
			continue;
		}
		let quantityFactor: number | null = null;
		if (QUANTITY_ACTIONS.has(parsed.type)) {
			try {
				const ratio = qtyRatio({ ...parsed, id: "", isin: "", exDate });
				quantityFactor = Number(ratio.num) / Number(ratio.den);
			} catch {
				quantityFactor = null;
			}
		}
		actions.push({
			...base,
			// A split to a higher face value is a consolidation: fewer shares.
			actionType:
				parsed.type === "split" && quantityFactor !== null && quantityFactor < 1
					? "consolidation"
					: parsed.type,
			quantityFactor,
			amountPerShare: parsed.amountPerShare ?? null,
			// Sure only when the kind AND its numbers were read cleanly.
			confidence:
				confidence === "high" && (!QUANTITY_ACTIONS.has(parsed.type) || quantityFactor !== null)
					? "high"
					: "low",
		});
	}
	return actions;
}
