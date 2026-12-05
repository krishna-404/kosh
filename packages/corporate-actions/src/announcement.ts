// One row of NSE's corporate-actions feed → what Kosh keeps of it. Pure.
//
// The feed (`/api/corporates-corporateActions?index=equities&from_date&to_date`)
// answers a month at a time for every listed company, each row with its ISIN —
// so actions are matched to shares by ISIN, never by a symbol that can change.

import { qtyRatio } from "./apply.js";
import { type DistributionPart, isDistribution, readDistribution } from "./distribution.js";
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
	/** A REIT's or InvIT's distribution: what each unit's amount is made of, when announced. */
	parts: DistributionPart[] | null;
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

/**
 * A bonus paid in another security — preference shares, debentures ("Scheme Of
 * Arrangement - Bonus Ncrps 4:1"). The equity held does not change.
 */
const BONUS_OTHER_RE =
	/\bbonus\b.*?\b(?:ncrps?|ocrps?|preference|pref\.?|debentures?|ncds?|bonds?)\b/i;

/**
 * NSE sometimes runs words together: "Annual General Meetingdividend - Rs 2.5 Per
 * Share", "Interimdividend", "Intdividend". Put the space (or the break) back.
 */
const unglue = (text: string): string =>
	text.replace(/\b(\w+?)(dividend)\b/gi, (_, before: string, word: string) =>
		/^(?:interim|int|final|special|spl)$/i.test(before) ? `${before} ${word}` : `${before}/${word}`,
	);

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
	const whole = unglue((row.subject ?? "").replace(/\s+/g, " ").trim());
	const exDate = feedDate(row.exDate);
	if (!whole || !exDate) return [];
	const isin = (row.isin ?? "").trim().toUpperCase() || null;
	const symbol = (row.symbol ?? "").trim() || null;
	const recordDate = feedDate(row.recDate);

	// A REIT's or InvIT's distribution: one payment per unit, and what it is
	// made of (interest, dividend, capital coming back) when it is announced.
	if (isDistribution(whole)) {
		const { amountPerUnit, parts } = readDistribution(whole);
		return [
			{
				isin,
				symbol,
				actionType: "dividend",
				exDate,
				recordDate,
				quantityFactor: null,
				amountPerShare: amountPerUnit,
				parts,
				rawText: whole,
				confidence: amountPerUnit ? "high" : "low",
			},
		];
	}

	// " And " joins actions; so does "/", except in "Rs 10/-".
	const pieces = whole
		.split(/\s+and\s+|\/(?!\s*-)/i)
		.map((piece) => piece.trim())
		.filter(Boolean);

	const actions: ReadAction[] = [];
	const perShare = /per\s+sh(?:are)?\b/i.test(whole);
	for (const rawText of pieces) {
		const base = { isin, symbol, exDate, recordDate, rawText, parts: null };
		if (BONUS_OTHER_RE.test(rawText)) {
			actions.push({
				...base,
				actionType: "bonus_other",
				quantityFactor: null,
				amountPerShare: null,
				confidence: "high",
			});
			continue;
		}
		// "Dividend - Rs 19/ Special Dividend - Rs 3 Per Share": the first part
		// lost its "Per Share" to the split, not its meaning.
		const read =
			perShare && /dividend/i.test(rawText) && !/per\s+(?:sh(?:are)?|unit)\b/i.test(rawText)
				? `${rawText} Per Share`
				: rawText;
		const { parsed, confidence } = parsePurpose(read);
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
