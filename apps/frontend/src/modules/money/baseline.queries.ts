import type { BaselineState } from "@connected-repo/zod-schemas/users/baseline.zod";
import { BASELINE, baselineWords, shortBenchmark } from "@frontend/copy/baseline.copy";
import type { BaselineWords } from "@frontend/copy/info.copy";
import { notify } from "@frontend/utils/notify";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRefreshMoney } from "./money.queries";

interface Baseline {
	slug: string;
	/** "NIFTY 50", "Gold". */
	name: string;
	/** Mid-sentence: "NIFTY", "gold". */
	short: string;
	/** For a note: "NIFTY 50" / "NIFTY 50", "Gold" / "gold". */
	words: BaselineWords;
}

/**
 * The benchmark this person compares everything with first (the server puts
 * it first in every list of benchmarks too), and the ones they could choose.
 */
export const useBaseline = (): Baseline & { options: BaselineState["options"] } => {
	const query = useQuery(orpc.me.baseline.queryOptions({ staleTime: 5 * 60_000 }));
	const chosen = query.data?.chosen ?? BASELINE.fallback;
	return {
		...chosen,
		short: shortBenchmark(chosen),
		words: baselineWords(chosen),
		options: query.data?.options ?? [],
	};
};

/** Compare with another benchmark from now on: changed on screen at once, every figure read again. */
export const useSetBaseline = () => {
	const queryClient = useQueryClient();
	const refresh = useRefreshMoney();
	const key = orpc.me.baseline.queryKey();
	const update = useMutation(
		orpc.me.setBaseline.mutationOptions({
			onMutate: async ({ slug }) => {
				await queryClient.cancelQueries({ queryKey: key });
				const previous = queryClient.getQueryData<BaselineState>(key);
				const next = previous?.options.find((o) => o.slug === slug);
				if (previous && next) queryClient.setQueryData(key, { ...previous, chosen: next });
				return { previous };
			},
			onSuccess: (saved) => {
				queryClient.setQueryData(key, saved);
				void refresh();
			},
			onError: (_error, _next, context) => {
				queryClient.setQueryData(key, context?.previous);
				notify(BASELINE.failed);
			},
		}),
	);
	return { set: (slug: string) => update.mutate({ slug }), isSaving: update.isPending };
};
