import type { CloseSeries } from "@backend/modules/market-data/services/prices.market.service";
import type {
	FiguresWindow,
	Holding,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { money } from "./dates.metrics";
import { rate } from "./rate.metrics";
import type { DatedAmount } from "./series.types.metrics";
import { pocketFlows, shadowOf, type Window } from "./window.metrics";

// One line of Holdings over the header's window: its own return, the same
// money in the person's baseline, and the gap. Pure. The return is the plain
// change over the window, always; the yearly rate (XIRR) comes beside it over
// a window long enough for one, and is shown only where named as XIRR.

/** What went into and came out of one script (or hand-entered asset) over a window. */
export interface ScriptMoney {
	/** Its value at the close the window starts from. */
	opening: number;
	/** + into it (buys), − out of it (sales, dividends), inside the window, oldest first. */
	flows: DatedAmount[];
	/** Its value at the window's end. */
	closing: number;
	bought: number;
	sold: number;
	/** Income paid out: dividends, less any capital a REIT or InvIT paid back. */
	received: number;
	capitalBack: number;
}

type WindowFigures = Pick<
	Holding,
	| "invested"
	| "gain"
	| "xirr"
	| "benchmarkXirr"
	| "benchmarkValue"
	| "effect"
	| "change"
	| "benchmarkChange"
	| "since"
>;

const ratio = (a: number, b: number) => (b > 0.005 ? a / b : null);

/**
 * The window's figures for one script. Its opening value is money put in on
 * the window's first close, its closing value money taken out on its last;
 * the baseline gets the same rupees on the same days (`shadowOf`). With
 * `valued` false (a hand-entered asset with no value entered yet) there is
 * no return to give.
 */
export function windowFigures(
	m: ScriptMoney,
	w: Window,
	described: Pick<FiguresWindow, "yearly">,
	baseline: CloseSeries | undefined,
	valued = true,
): WindowFigures {
	const opened = Math.abs(m.opening) >= 0.005;
	const since = opened ? w.from : (m.flows[0]?.date ?? null);
	// `opening + bought` is exactly `bought` from the very start, so "All" gives what it always did.
	const invested = m.opening + m.bought - m.capitalBack;
	const gain = m.closing + m.sold + m.received - invested;
	if (since === null)
		return {
			invested: money(0),
			gain: money(0),
			xirr: null,
			benchmarkXirr: null,
			benchmarkValue: null,
			effect: null,
			change: null,
			benchmarkChange: null,
			since: null,
		};

	const yearly = described.yearly;
	const shadow = valued
		? shadowOf({ opening: m.opening, flows: m.flows }, w, baseline)
		: null;
	const sameMoney = shadow?.value ?? null;
	const putIn = m.opening + m.bought;
	return {
		invested: money(invested),
		gain: money(gain),
		xirr:
			yearly && valued
				? rate(pocketFlows(m.opening, m.flows, m.closing, w))
				: null,
		benchmarkXirr: yearly ? (shadow?.xirr ?? null) : null,
		benchmarkValue: sameMoney === null ? null : money(sameMoney),
		effect: sameMoney === null ? null : money(m.closing - sameMoney),
		// The plain change over the window, what every screen shows; the yearly rate (XIRR) is beside it only where so named.
		change: valued ? ratio(gain, putIn) : null,
		benchmarkChange:
			sameMoney !== null
				? ratio(sameMoney + m.sold + m.received - invested, putIn)
				: null,
		since,
	};
}
