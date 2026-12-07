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
	/**
	 * Whether that is the only ratio that gives the count. A few shares fit
	 * many — 1 that became 11 fits 11:1, 23:2, 34:3… — and then the counts
	 * cannot say which the scheme was.
	 */
	exact: boolean;
}

const MAX_DENOMINATOR = 20;

/** Shares held after an action that gives `factor` per share: whole shares only. */
export const wholeShares = (held: number, factor: number): number =>
	Math.floor(held * factor + 1e-6);

/**
 * Every ratio, in lowest terms, that turns `out` shares into exactly
 * `arrived` whole ones — the simplest first.
 */
export function ratiosGiving(out: number, arrived: number): { factor: number; ratio: string }[] {
	if (!(out > 0) || !(arrived > 0)) return [];
	const ratios: { factor: number; ratio: string }[] = [];
	for (let q = 1; q <= MAX_DENOMINATOR; q++) {
		const low = Math.max(1, Math.floor((arrived * q) / out));
		const high = Math.ceil(((arrived + 1) * q) / out);
		for (let p = low; p <= high; p++)
			if (wholeShares(out, p / q) === arrived) {
				// Lowest terms: 46:4 is 23:2.
				const g = gcd(p, q);
				const ratio = `${p / g}:${q / g}`;
				if (!ratios.some((r) => r.ratio === ratio)) ratios.push({ factor: p / q, ratio });
			}
	}
	return ratios;
}

export function swapTerms(out: number, arrived: number): SwapTerms | null {
	if (!(out > 0) || !(arrived > 0)) return null;
	const ratios = ratiosGiving(out, arrived);
	const simplest = ratios[0];
	return simplest
		? { ...simplest, exact: ratios.length === 1 }
		: { factor: arrived / out, ratio: null, exact: false };
}

function gcd(a: number, b: number): number {
	return b === 0 ? a : gcd(b, a % b);
}
