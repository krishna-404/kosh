import type {
	Sold,
	SoldScript,
} from "@connected-repo/zod-schemas/kosh/sold.zod";
import { money } from "./dates.metrics";

// One script's sales, added up as they are worked through, and the answer
// made from them: each script (its profit or loss, against the baseline
// while held, and had it been kept), then the totals.

const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const orMoney = (n: number | null) => (n === null ? null : money(n));

export interface Tally {
	instrumentId: string;
	soldFrom: Map<string, string>;
	sales: number;
	firstSold: string;
	lastSold: string;
	quantity: number;
	soldFor: number;
	// While held. `known` is false once a sale's buys are not all in the statements.
	known: boolean;
	boughtFor: number;
	firstBought: string | null;
	heldDividends: number;
	sameInBaseline: number | null;
	// Had they been kept, to today. A figure is null once any part of it has no price.
	kept: number | null;
	inPortfolio: number | null;
	inBaseline: number | null;
}

export const freshTally = (instrumentId: string, date: string): Tally => ({
	instrumentId,
	soldFrom: new Map(),
	sales: 0,
	firstSold: date,
	lastSold: date,
	quantity: 0,
	soldFor: 0,
	known: true,
	boughtFor: 0,
	firstBought: null,
	heldDividends: 0,
	sameInBaseline: 0,
	kept: 0,
	inPortfolio: 0,
	inBaseline: 0,
});

export function soldScript(
	x: Tally,
	named: ReadonlyMap<string, { symbolCanonical: string; name: string }>,
	stillHeld: boolean,
): SoldScript {
	const instrument = named.get(x.instrumentId);
	const gain = x.soldFor + x.heldDividends - x.boughtFor;
	const same = x.sameInBaseline;
	return {
		instrumentId: x.instrumentId,
		symbol: instrument?.symbolCanonical ?? "",
		name: instrument?.name ?? "",
		stillHeld,
		soldFrom: [...x.soldFrom].map(([accountId, label]) => ({
			accountId,
			label,
		})),
		sales: x.sales,
		firstSold: x.firstSold,
		lastSold: x.lastSold,
		quantity: trim(x.quantity),
		soldFor: money(x.soldFor),
		held: x.known
			? {
					boughtFor: money(x.boughtFor),
					firstBought: x.firstBought,
					dividends: money(x.heldDividends),
					gain: money(gain),
					change: ratio(gain, x.boughtFor),
					sameInBaseline: orMoney(same),
					baselineChange:
						same === null
							? null
							: ratio(same + x.heldDividends - x.boughtFor, x.boughtFor),
					vsBaseline: same === null ? null : money(x.soldFor - same),
				}
			: null,
		ifKept: {
			kept: orMoney(x.kept),
			keptChange: changeOn(x.kept, x.soldFor),
			inPortfolio: orMoney(x.inPortfolio),
			portfolioChange: changeOn(x.inPortfolio, x.soldFor),
			inBaseline: orMoney(x.inBaseline),
			baselineChange: changeOn(x.inBaseline, x.soldFor),
			vsPortfolio: gapOf(x.kept, x.inPortfolio),
			vsBaseline: gapOf(x.kept, x.inBaseline),
			gap: pointsBetween(
				changeOn(x.kept, x.soldFor),
				changeOn(x.inPortfolio, x.soldFor),
			),
		},
	};
}

const changeOn = (now: number | null, from: number) =>
	now === null ? null : ratio(now - from, from);
const gapOf = (a: number | null, b: number | null) =>
	a === null || b === null ? null : money(a - b);
/**
 * One change less another, to a tenth of a percentage point (0.001): close
 * enough to be level is exactly 0, so the counts and the words agree.
 */
const pointsBetween = (a: number | null, b: number | null) =>
	a === null || b === null ? null : Math.round((a - b) * 1000) / 1000 || 0;

export function soldTotals(
	scripts: readonly SoldScript[],
	today: string,
): Sold["total"] {
	const add = <T>(list: readonly T[], pick: (x: T) => string | null) =>
		list.reduce((total, x) => total + Number(pick(x) ?? 0), 0);
	const compared = scripts.filter((x) => x.held?.vsBaseline != null);
	const held = {
		boughtFor: add(compared, (x) => x.held?.boughtFor ?? null),
		soldFor: add(compared, (x) => x.soldFor),
		dividends: add(compared, (x) => x.held?.dividends ?? null),
		sameInBaseline: add(compared, (x) => x.held?.sameInBaseline ?? null),
	};
	return {
		soldFor: money(add(scripts, (x) => x.soldFor)),
		held: {
			boughtFor: money(held.boughtFor),
			soldFor: money(held.soldFor),
			dividends: money(held.dividends),
			sameInBaseline: money(held.sameInBaseline),
			vsBaseline: money(add(compared, (x) => x.held?.vsBaseline ?? null)),
			change: ratio(
				held.soldFor + held.dividends - held.boughtFor,
				held.boughtFor,
			),
			baselineChange: ratio(
				held.sameInBaseline + held.dividends - held.boughtFor,
				held.boughtFor,
			),
			ahead: compared.filter((x) => Number(x.held?.vsBaseline) >= 0).length,
			behind: compared.filter((x) => Number(x.held?.vsBaseline) < 0).length,
			unknown: scripts.length - compared.length,
		},
		ifKept: keptTotals(scripts, today),
		exits: exitsOf(scripts),
	};
}

/** The scripts with both figures had they been kept, added up; the baseline over the same scripts or not at all. */
function keptTotals(
	scripts: readonly SoldScript[],
	today: string,
): Sold["total"]["ifKept"] {
	const priced = scripts.filter((x) => x.ifKept.gap !== null);
	const add = (pick: (x: SoldScript) => string | null) =>
		priced.reduce((total, x) => total + Number(pick(x) ?? 0), 0);
	const soldFor = add((x) => x.soldFor);
	const kept = add((x) => x.ifKept.kept);
	const inPortfolio = add((x) => x.ifKept.inPortfolio);
	const inBaseline =
		priced.length > 0 && priced.every((x) => x.ifKept.inBaseline !== null)
			? add((x) => x.ifKept.inBaseline)
			: null;
	const keptChange = ratio(kept - soldFor, soldFor);
	const portfolioChange = ratio(inPortfolio - soldFor, soldFor);
	return {
		soldFor: money(soldFor),
		kept: money(kept),
		inPortfolio: money(inPortfolio),
		keptChange,
		portfolioChange,
		vsPortfolio: money(kept - inPortfolio),
		gap: pointsBetween(keptChange, portfolioChange),
		inBaseline: orMoney(inBaseline),
		baselineChange:
			inBaseline === null ? null : ratio(inBaseline - soldFor, soldFor),
		vsBaseline: inBaseline === null ? null : money(kept - inBaseline),
		// Level counts as right: keeping would have done no better.
		right: priced.filter((x) => (x.ifKept.gap ?? 0) <= 0).length,
		wrong: priced.filter((x) => (x.ifKept.gap ?? 0) > 0).length,
		unknown: scripts.length - priced.length,
		today,
	};
}

/** The scripts sold at a profit and at a loss, each counted and added up; a loss as a positive amount. */
function exitsOf(scripts: readonly SoldScript[]): Sold["total"]["exits"] {
	const known = scripts.flatMap((x) => (x.held ? [Number(x.held.gain)] : []));
	const profits = known.filter((gain) => gain >= 0);
	const losses = known.filter((gain) => gain < 0);
	const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
	return {
		profit: { count: profits.length, amount: money(total(profits)) },
		loss: { count: losses.length, amount: money(-total(losses)) },
		unknown: scripts.length - known.length,
	};
}

export const emptySold = (
	scope: Sold["scope"],
	window: Sold["window"],
	today: string,
): Sold => ({ scope, window, total: soldTotals([], today), scripts: [] });
