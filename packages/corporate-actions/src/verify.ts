import { ratiosGiving } from "./swap.js";

// Can a second, independent source confirm an action? Pure checks: each
// takes what that source shows and says whether it points to the same
// factor. None of them is trusted alone.

/** How far a source may sit from the factor and still agree (circuit limits, rounding). */
const TOLERANCE = 0.2;

const near = (a: number, b: number, tolerance = TOLERANCE): boolean =>
	Number.isFinite(a) && Number.isFinite(b) && b !== 0 && Math.abs(a / b - 1) <= tolerance;

/**
 * NSE's daily price file does not adjust the previous close, so on the
 * ex-date the close falls by the factor: CDSL's 1:1 bonus took it from
 * ₹2,898.10 to ₹1,568.50. It confirms the action when the move matches the
 * factor AND is too large to be an ordinary day — a 1:10 bonus (×1.1) moves
 * the price no more than the market might, so the price cannot speak for it.
 */
export function priceConfirms(factor: number, closeBefore: number, closeOnExDate: number): boolean {
	if (!(factor > 0) || !(closeBefore > 0) || !(closeOnExDate > 0)) return false;
	const move = closeOnExDate / closeBefore;
	const ordinary = Math.abs(move - 1) <= TOLERANCE;
	const expectedOrdinary = Math.abs(1 / factor - 1) <= TOLERANCE;
	return !ordinary && !expectedOrdinary && near(move * factor, 1);
}

/** The factor a price move points to, for a reviewer to see. */
export const impliedFactor = (closeBefore: number, closeOnExDate: number): number | null =>
	closeBefore > 0 && closeOnExDate > 0 ? closeBefore / closeOnExDate : null;

/**
 * A broker credits the new shares an action creates (a 1:1 bonus on 36
 * shares: 36 more). The factor that points to is (held + credited) / held.
 */
export function creditFactor(heldBefore: number, credited: number): number | null {
	if (!(heldBefore > 0) || !(credited > 0)) return null;
	return (heldBefore + credited) / heldBefore;
}

/** A credit confirms an action when it falls soon after the ex-date and matches the factor. */
export function creditConfirms(
	factor: number,
	exDate: string,
	credit: { date: string; heldBefore: number; quantity: number },
	withinDays = 45,
): boolean {
	const days =
		(Date.parse(`${credit.date}T00:00:00Z`) - Date.parse(`${exDate}T00:00:00Z`)) / 86_400_000;
	if (days < -3 || days > withinDays) return false;
	const implied = creditFactor(credit.heldBefore, credit.quantity);
	// Whole shares are credited: allow for the fraction paid in cash.
	return (
		implied !== null &&
		Math.abs(implied * credit.heldBefore - factor * credit.heldBefore) < 1 + 1e-9
	);
}

/** A holdings statement after the ex-date confirms when it shows what the action predicts. */
export function holdingsConfirm(
	expectedWithAction: number,
	expectedWithout: number,
	reported: number,
): boolean {
	if (Math.abs(expectedWithAction - expectedWithout) < 1) return false;
	return Math.abs(reported - expectedWithAction) < 1 && Math.abs(reported - expectedWithout) >= 1;
}

/** Two ISINs on the same share line: a face-value change gave the share a new number. */
export const sameShareLine = (a: string, b: string): boolean =>
	/^INE[A-Z0-9]{4}01\d{3}$/.test(a) &&
	/^INE[A-Z0-9]{4}01\d{3}$/.test(b) &&
	a.slice(0, 9) === b.slice(0, 9) &&
	a !== b;

/**
 * One company's shares swapped for another's: just before the swap, the old
 * share trades a little below the ratio times the new one — whoever buys it
 * waits for the new shares before they can sell (4–6% below is common in the
 * last days). Up to 10% below, or 3% above, the
 * closes confirm the ratio. More than 5% above, the old share was worth more
 * than its new shares — cash or another security paid on top, which the ratio
 * leaves out — and more than 20% below is another ratio: either way they
 * disagree.
 */
export function ratioVerdict(
	factor: number,
	closeOld: number,
	closeNew: number,
): "agrees" | "disagrees" | "unclear" {
	if (!(factor > 0) || !(closeOld > 0) || !(closeNew > 0)) return "unclear";
	const gap = closeOld / (closeNew * factor) - 1;
	if (gap >= -0.1 && gap <= 0.03) return "agrees";
	return gap > 0.05 || gap < -0.2 ? "disagrees" : "unclear";
}

/** What a broker's credit and the exchange's closes say together about a share no feed announces. */
export interface CreditReading {
	/** The day the close moved: the ex-date. */
	exDate: string;
	/** New shares per share held. */
	factor: number;
	/** "1:1" style, new shares for old. */
	ratio: string;
	closeBefore: number;
	closeOnExDate: number;
}

/**
 * A share only BSE lists has no announcement Kosh can read, so a bonus or a
 * split there is first seen as a broker crediting shares. The exchange's
 * closes can speak for it: among the days around the credit (oldest first),
 * exactly one must have moved too far to be ordinary trading, and exactly one
 * whole-share ratio that turns `held` into `after` must match that move. A
 * small holding fits many ratios and a thin share can jump on its own: then
 * this says nothing, and a reviewer decides.
 */
export function readCredit(
	held: number,
	after: number,
	closes: readonly { date: string; close: number }[],
): CreditReading | null {
	if (!(held > 0) || !(after > held)) return null;
	const jumps: { exDate: string; before: number; on: number }[] = [];
	let before: number | null = null;
	for (const on of closes) {
		if (
			before !== null &&
			before > 0 &&
			on.close > 0 &&
			Math.abs(on.close / before - 1) > TOLERANCE
		)
			jumps.push({ exDate: on.date, before, on: on.close });
		before = on.close;
	}
	const jump = jumps.length === 1 ? jumps[0] : undefined;
	if (!jump) return null;
	const fitting = ratiosGiving(held, after).filter((r) =>
		priceConfirms(r.factor, jump.before, jump.on),
	);
	const only = fitting.length === 1 ? fitting[0] : undefined;
	return only
		? {
				exDate: jump.exDate,
				factor: only.factor,
				ratio: only.ratio,
				closeBefore: jump.before,
				closeOnExDate: jump.on,
			}
		: null;
}
