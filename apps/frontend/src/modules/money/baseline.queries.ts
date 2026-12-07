import { BASELINE, baselineWords, shortBenchmark } from "@frontend/copy/baseline.copy";
import type { BaselineWords } from "@frontend/copy/info.copy";
import { useView } from "./view.queries";

interface Baseline {
	/** Its key: a benchmark's slug ("nifty50"), else `i:…` or `s:…`. */
	slug: string;
	/** "NIFTY 50", "Gold", "Force Motors", "Anil · Zerodha". */
	name: string;
	/** Mid-sentence: "NIFTY", "gold". */
	short: string;
	/** For a note: "NIFTY 50" / "NIFTY 50", "Gold" / "gold". */
	words: BaselineWords;
}

/**
 * The main baseline: what every "ahead of" and "behind" is against (the
 * server puts it first in every list of benchmarks too). Chosen in the header.
 */
export const useBaseline = (): Baseline => {
	const { baselines } = useView();
	const main = baselines[0];
	const chosen = main ? { slug: main.key, name: main.name } : BASELINE.fallback;
	return { ...chosen, short: shortBenchmark(chosen), words: baselineWords(chosen) };
};
