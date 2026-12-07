import type { HoldingEvent } from "@connected-repo/corporate-actions/holdings";
import type { Payout } from "@connected-repo/corporate-actions/lots";
import type {
	DividendPoint,
	ExternalFlow,
	ManagerFee,
} from "./series.types.metrics";

// What other modules feed into a series. Each registers itself here at load
// rather than being imported by the series, so metrics depends on none of
// them; until one loads, its part is empty.

/**
 * Changes to what is held, on a day, without a trade: a split or bonus
 * multiplies a holding, a merger moves it to another company, a demerger
 * adds one. Applied at the start of the ex-date. Filled in by the
 * corporate-actions module (only actions that apply); until it loads there
 * are none.
 */
let holdingEvents: (
	instrumentIds: readonly string[],
) => Promise<HoldingEvent[]> = async () => [];
export const setHoldingEventSource = (source: typeof holdingEvents): void => {
	holdingEvents = source;
};

/** Filled in by the dividends module; until it loads there are none. */
let dividends: (accountId: string) => Promise<DividendPoint[]> = async () => [];
export const setDividendSource = (source: typeof dividends): void => {
	dividends = source;
};

/**
 * What each of these shares paid per share on its ex-dates, as announced —
 * what shares that were sold would have been paid had they been kept.
 * Filled in by the dividends module; until it loads there are none.
 */
let payouts: (instrumentIds: readonly string[]) => Promise<Payout[]> =
	async () => [];
export const setPayoutSource = (source: typeof payouts): void => {
	payouts = source;
};

/** Filled in by the fees module; until it loads nobody is charged anything. */
let managerFees: (
	accountId: string,
	account: {
		start: string;
		today: string;
		valueOn: (date: string) => number;
		flows: readonly ExternalFlow[];
	},
) => Promise<ManagerFee[]> = async () => [];
export const setFeeSource = (source: typeof managerFees): void => {
	managerFees = source;
};

export const holdingEventsFor: typeof holdingEvents = (instrumentIds) =>
	holdingEvents(instrumentIds);
export const dividendsFor: typeof dividends = (accountId) =>
	dividends(accountId);
export const payoutsFor: typeof payouts = (instrumentIds) =>
	payouts(instrumentIds);
export const managerFeesFor: typeof managerFees = (accountId, account) =>
	managerFees(accountId, account);
