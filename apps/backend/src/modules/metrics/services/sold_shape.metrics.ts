import type {
	Sold,
	SoldScript,
} from "@connected-repo/zod-schemas/kosh/sold.zod";
import { money } from "./dates.metrics";

// One script's sales, added up as they are worked through, and the answer
// made from them: each script (its profit or loss, and against the baseline
// while held), then the totals.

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
	};
}

export function soldTotals(scripts: readonly SoldScript[]): Sold["total"] {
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
		exits: exitsOf(scripts),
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
			exits: {
				profit: { count: 0, amount: zero },
				loss: { count: 0, amount: zero },
				unknown: 0,
			},
		},
		scripts: [],
	};
}
