// One company's shares exchanged for another's (a merger, an amalgamation):
// the terms an account's own numbers imply. Pure.
//
// A scheme gives whole shares only — the fractions are sold together and
// paid out in cash — so `out` shares at p:q become ⌊out × p ⁄ q⌋. Reading
// the ratio back from what arrived looks for the smallest q that gives
// exactly that count: 31 shares that became 356 are 23 for 2, not 11.48.

export interface SwapTerms {
	/** Shares of the new company per share held. */
	factor: number;
	/** "23:2" — new shares for old — when a whole-number ratio gives exactly the count. */
	ratio: string | null;
}

const MAX_DENOMINATOR = 20;

/** Shares held after an action that gives `factor` per share: whole shares only. */
export const wholeShares = (held: number, factor: number): number =>
	Math.floor(held * factor + 1e-6);

export function swapTerms(out: number, arrived: number): SwapTerms | null {
	if (!(out > 0) || !(arrived > 0)) return null;
	for (let q = 1; q <= MAX_DENOMINATOR; q++) {
		const low = Math.max(1, Math.floor((arrived * q) / out));
		const high = Math.ceil(((arrived + 1) * q) / out);
		for (let p = low; p <= high; p++)
			if (wholeShares(out, p / q) === arrived) {
				// Lowest terms: 46:4 is 23:2.
				const g = gcd(p, q);
				return { factor: p / q, ratio: `${p / g}:${q / g}` };
			}
	}
	return { factor: arrived / out, ratio: null };
}

function gcd(a: number, b: number): number {
	return b === 0 ? a : gcd(b, a % b);
}
