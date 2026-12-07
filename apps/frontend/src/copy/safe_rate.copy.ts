/**
 * The safe rate: what a no-risk deposit would have paid, which the Sharpe and
 * Sortino ratios measure a return against. Each person sets their own.
 */
export const SAFE_RATE = {
	title: "Safe rate",
	body: "What a no-risk deposit pays you, a year. The Sharpe and Sortino ratios measure your return against it. Kosh uses 6.5%, about what a bank fixed deposit pays, until you set your own.",
	label: "Safe rate, % a year",
	help: "Between 0 and 20, up to two decimals.",
	invalid: "Give a rate between 0 and 20, with up to two decimals.",
	save: "Save",
	reset: (rate: string) => `Use ${rate}`,
	saved: (rate: string) => `Sharpe and Sortino now measure against ${rate}.`,
	failed: "Couldn’t change the safe rate. Try again.",
} as const;

/** 0.065 → "6.5%". */
export const percentOf = (rate: number): string => `${Number((rate * 100).toFixed(2))}%`;
