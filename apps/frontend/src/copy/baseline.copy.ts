/**
 * The baseline: the one benchmark every "ahead of" and "behind" in Kosh is
 * against. Chosen once, in Profile or beside the overview's comparison.
 */

/** How a benchmark is called mid-sentence: "ahead of NIFTY", "behind gold". */
const SHORT: Record<string, string> = { nifty50: "NIFTY", gold: "gold" };

/** "NIFTY", "gold" — any other benchmark by its own name. */
export const shortBenchmark = (b: { slug: string; name: string }): string => SHORT[b.slug] ?? b.name;

/** A benchmark named in a note: its full name as a title, lower-case mid-sentence where that is how it is said ("gold"). */
export const baselineWords = (b: { slug: string; name: string }): { name: string; mid: string } => ({
	name: b.name,
	mid: SHORT[b.slug] === b.name.toLowerCase() ? b.name.toLowerCase() : b.name,
});

/** A word at the start of a sentence or a title: "Gold on the same money". */
export const capFirst = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

export const BASELINE = {
	/** Before the choice is in: what most people compare with. */
	fallback: { slug: "nifty50", name: "NIFTY 50" },
	title: "Compare with",
	body: "Every “ahead of” and “behind” in Kosh — your return, each script, each account, each group — is against this, on the same money and the same dates.",
	pickerLabel: "What your money is compared with",
	failed: "Couldn’t change what your money is compared with. Try again.",
} as const;
