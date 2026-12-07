import type { DateRange, Period } from "@connected-repo/zod-schemas/kosh/money.zod";

/** The stretch of time every figure is over: days picked on a chart win over the period. */
export interface Span {
	period: Period;
	range: DateRange | null;
}

export const ALL_TIME: Span = { period: "all", range: null };
