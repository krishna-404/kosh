// A REIT's or InvIT's distribution → what it is made of. Pure.
//
// A unit pays one amount, announced with its parts: "Distribution - Rs 3.55
// Per Unit Consisting Interest - Rs 2.9510 Per Unit/ Capital Repayment - Re
// 0.5621 Per Unit/ Other Income - Re 0.0369 Per Unit". Interest, dividend and
// other income are income. A repayment of capital (or of the trust's loans to
// its SPVs, or "principal") is the unitholder's own money coming back: it
// lowers what the units cost, it is not income. NSE writes the parts a dozen
// ways — amount before or after the word, "/", "&", ",", "And" between them —
// so each part is found by its amount and named by the words beside it.

export const DISTRIBUTION_PART_KINDS = ["interest", "dividend", "capital", "other"] as const;
export type DistributionPartKind = (typeof DISTRIBUTION_PART_KINDS)[number];

export interface DistributionPart {
	kind: DistributionPartKind;
	/** Rupees per unit, as announced. */
	amountPerUnit: string;
}

export interface ReadDistribution {
	/** Rupees per unit in all; null when no amount could be read. */
	amountPerUnit: string | null;
	/** What it is made of, when the parts add up to the whole; otherwise null. */
	parts: DistributionPart[] | null;
}

const RUPEE = String.raw`r(?:s|e)\.?`;
const AMOUNT = String.raw`(\d+(?:\.\d+)?)`;

/** "Distribution", and NSE's shortened "Distributn". */
const DISTRIBUTION_RE = /^distribu\w*\b/i;
const HEAD_RE = new RegExp(
	String.raw`^distribu\w*\s*-?\s*(?:${RUPEE}\s*)?${AMOUNT}(?:\s*/\s*-)?(?:\s*per\s+unit)?\s*(?:(?:consist\w*|compris\w*)(?:\s+of)?)?`,
	"i",
);
const AMOUNTS_RE = new RegExp(String.raw`${RUPEE}\s*-?\s*${AMOUNT}`, "gi");
const AMOUNT_RE = new RegExp(String.raw`${RUPEE}\s*-?\s*${AMOUNT}`, "i");

export const isDistribution = (text: string): boolean => DISTRIBUTION_RE.test(text.trim());

/** Which part a stretch of words names. Capital first: "repayment of SPV debt" is not interest. */
function kindOf(words: string): DistributionPartKind {
	const w = words.toLowerCase();
	if (
		/return\s+(?:of|on)\s+capital|capital\s+repay|repay\w*\s+of\s+(?:capital|spv|share\s*holder|debt|loan)|repay\w*\s+(?:of\s+)?spv|principal/.test(
			w,
		)
	)
		return "capital";
	if (/dividend/.test(w)) return "dividend";
	if (/interest|interst/.test(w)) return "interest";
	return "other";
}

/** Thousandths of a paisa: whole numbers, so parts add up without float error. */
const units = (amount: string): number => Math.round(Number(amount) * 100_000);

export function readDistribution(text: string): ReadDistribution {
	const whole = text.replace(/\s+/g, " ").trim();
	const head = HEAD_RE.exec(whole);
	// "Distribution - Interest Re 0.24 Per Unit": no total, only its one part.
	const rest = head ? whole.slice(head[0].length) : whole.replace(DISTRIBUTION_RE, "");
	const found = partsOf(rest);
	const amountPerUnit = head?.[1] ?? (found.length > 0 ? String(sumOf(found) / 100_000) : null);
	if (amountPerUnit === null) return { amountPerUnit: null, parts: null };
	// "Rs 1.99 Per Unit In The Form Of Interest": the whole of it is one kind.
	const parts =
		found.length === 0 && /[a-z]{4,}/i.test(rest) ? [{ kind: kindOf(rest), amountPerUnit }] : found;
	// Parts are trusted only when they add up to the whole (to a paisa).
	const adds = parts.length > 0 && Math.abs(sumOf(parts) - units(amountPerUnit)) <= 1_000;
	return { amountPerUnit, parts: adds ? parts : null };
}

const sumOf = (parts: readonly DistributionPart[]): number =>
	parts.reduce((total, part) => total + units(part.amountPerUnit), 0);

/**
 * "/" and "&" separate parts. "And", or nothing but the end of "Per Unit",
 * does only where a stretch carries more than one amount ("Repayment Of SPV
 * Debt And NCDs - Rs 2.38" is one part; "Interest - Rs 2.31 Per Unit
 * Principal Payment - Re 0.11 Per Unit" is two). Not ",": dates carry one.
 */
function partsOf(rest: string): DistributionPart[] {
	const pieces = rest
		.split(/\/(?!\s*-)|&/)
		.flatMap((piece) => {
			const amounts = piece.match(AMOUNTS_RE) ?? [];
			if (amounts.length <= 1) return [piece];
			const byAnd = piece.split(/\s+and\s+/i);
			if (byAnd.length > 1) return byAnd;
			// Words before each amount ("Interest - Rs 2.31 Per Unit Principal …"): cut after
			// "Per Unit". Words after it ("Re 0.25 Per Unit As Interest Re 0.40 …"): cut before "Rs".
			const after = piece.split(/(?<=per\s+unit)\s+/i);
			return AMOUNT_RE.test(after[after.length - 1] ?? "")
				? after
				: piece.split(/\s+(?=r[se]\.?\s*-?\s*\d)/i);
		})
		.map((piece) => piece.trim())
		.filter(Boolean);

	const parts: DistributionPart[] = [];
	for (const piece of pieces) {
		const found = AMOUNT_RE.exec(piece);
		// "Consistingrs 1.1113 Per Unit - Interest": the rupee sign ran into a word.
		// Only a number with paise counts then — a date's "15" or "2025" never does.
		const amount = found?.[1] ?? /(\d+\.\d+)/.exec(piece)?.[1];
		if (amount === undefined) continue;
		const words = piece.replace(/\d+(?:\.\d+)?/g, " ");
		parts.push({ kind: kindOf(words), amountPerUnit: amount });
	}
	return parts;
}

/** The part of each unit's distribution that is capital coming back (0 when none or not known). */
export const capitalPerUnit = (parts: readonly DistributionPart[] | null): number =>
	(parts ?? [])
		.filter((part) => part.kind === "capital")
		.reduce((total, part) => total + units(part.amountPerUnit), 0) / 100_000;
