import type {
	Sold,
	SoldScript,
} from "@connected-repo/zod-schemas/kosh/sold.zod";
import { money } from "./dates.metrics";

// One script's sales, added up as they are worked through, and the answer
// made from them: each script, then the totals.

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
	// Since the sale. A figure is null once any part of it has no price.
	worthToday: number | null;
	keptDividends: number;
	reinvested: number;
	idle: number;
	into: Map<string, number>;
	bought: number | null;
	inBaseline: number | null;
	priceDate: string | null;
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
	worthToday: 0,
	keptDividends: 0,
	reinvested: 0,
	idle: 0,
	into: new Map(),
	bought: 0,
	inBaseline: 0,
	priceDate: null,
});

export function soldScript(
	x: Tally,
	named: ReadonlyMap<string, { symbolCanonical: string; name: string }>,
	stillHeld: boolean,
): SoldScript {
	const instrument = named.get(x.instrumentId);
	const gain = x.soldFor + x.heldDividends - x.boughtFor;
	const kept = x.worthToday === null ? null : x.worthToday + x.keptDividends;
	const instead = x.bought === null ? null : x.bought + x.idle;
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
		after: {
			worthToday: orMoney(x.worthToday),
			dividends: money(x.keptDividends),
			kept: orMoney(kept),
			keptChange: kept === null ? null : ratio(kept - x.soldFor, x.soldFor),
			reinvested: money(x.reinvested),
			idle: money(x.idle),
			into: [...x.into]
				.sort((a, b) => b[1] - a[1])
				.map(([instrumentId, amount]) => ({
					instrumentId,
					symbol: named.get(instrumentId)?.symbolCanonical ?? "",
					amount: money(amount),
				})),
			bought: orMoney(x.bought),
			instead: orMoney(instead),
			insteadChange:
				instead === null ? null : ratio(instead - x.soldFor, x.soldFor),
			result: kept === null || instead === null ? null : money(instead - kept),
			inBaseline: orMoney(x.inBaseline),
			baselineChange:
				x.inBaseline === null
					? null
					: ratio(x.inBaseline - x.soldFor, x.soldFor),
			vsBaseline:
				kept === null || x.inBaseline === null
					? null
					: money(x.inBaseline - kept),
		},
		priceDate: x.priceDate,
	};
}

export function soldTotals(scripts: readonly SoldScript[]): Sold["total"] {
	const add = <T>(list: readonly T[], pick: (x: T) => string | null) =>
		list.reduce((total, x) => total + Number(pick(x) ?? 0), 0);
	const compared = scripts.filter((x) => x.held?.vsBaseline != null);
	const priced = scripts.filter((x) => x.after.result !== null);
	const held = {
		boughtFor: add(compared, (x) => x.held?.boughtFor ?? null),
		soldFor: add(compared, (x) => x.soldFor),
		dividends: add(compared, (x) => x.held?.dividends ?? null),
		sameInBaseline: add(compared, (x) => x.held?.sameInBaseline ?? null),
	};
	const after = {
		soldFor: add(priced, (x) => x.soldFor),
		kept: add(priced, (x) => x.after.kept),
		instead: add(priced, (x) => x.after.instead),
	};
	// Against the baseline over the same scripts, or not at all.
	const inBaseline =
		priced.length > 0 && priced.every((x) => x.after.inBaseline !== null)
			? add(priced, (x) => x.after.inBaseline)
			: null;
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
		after: {
			soldFor: money(after.soldFor),
			kept: money(after.kept),
			reinvested: money(add(priced, (x) => x.after.reinvested)),
			idle: money(add(priced, (x) => x.after.idle)),
			bought: money(add(priced, (x) => x.after.bought)),
			instead: money(after.instead),
			result: money(add(priced, (x) => x.after.result)),
			keptChange: ratio(after.kept - after.soldFor, after.soldFor),
			insteadChange: ratio(after.instead - after.soldFor, after.soldFor),
			paidOff: priced.filter((x) => Number(x.after.result) >= 0).length,
			tooSoon: priced.filter((x) => Number(x.after.result) < 0).length,
			unpriced: scripts.length - priced.length,
			inBaseline: orMoney(inBaseline),
			baselineChange:
				inBaseline === null
					? null
					: ratio(inBaseline - after.soldFor, after.soldFor),
			vsBaseline: inBaseline === null ? null : money(inBaseline - after.kept),
		},
	};
}

export function emptySold(scope: Sold["scope"], window: Sold["window"]): Sold {
	const zero = money(0);
	return {
		scope,
		window,
		total: {
			soldFor: zero,
			held: {
				boughtFor: zero,
				soldFor: zero,
				dividends: zero,
				sameInBaseline: zero,
				vsBaseline: zero,
				change: null,
				baselineChange: null,
				ahead: 0,
				behind: 0,
				unknown: 0,
			},
			after: {
				soldFor: zero,
				kept: zero,
				reinvested: zero,
				idle: zero,
				bought: zero,
				instead: zero,
				result: zero,
				keptChange: null,
				insteadChange: null,
				paidOff: 0,
				tooSoon: 0,
				unpriced: 0,
				inBaseline: null,
				baselineChange: null,
				vsBaseline: null,
			},
		},
		scripts: [],
	};
}
