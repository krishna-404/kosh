import { DEFAULT_SAFE_RATE } from "@connected-repo/zod-schemas/users/safe_rate.zod";
import { SAFE_RATE } from "@frontend/copy/safe_rate.copy";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { notify } from "@frontend/utils/notify";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** The rate this person's Sharpe and Sortino measure against, and whether they set it. */
export const useSafeRate = () => {
	const query = useQuery(orpc.me.safeRate.queryOptions({ staleTime: 5 * 60_000 }));
	return query.data ?? { rate: DEFAULT_SAFE_RATE, chosen: false };
};

/** Measure against another rate from now on (null: back to the default); every figure read again. */
export const useSetSafeRate = () => {
	const queryClient = useQueryClient();
	const refresh = useRefreshMoney();
	const update = useMutation(
		orpc.me.setSafeRate.mutationOptions({
			onSuccess: (saved) => {
				queryClient.setQueryData(orpc.me.safeRate.queryKey(), saved);
				void refresh();
			},
			onError: () => notify(SAFE_RATE.failed),
		}),
	);
	return {
		set: (rate: number | null, onDone?: () => void) => update.mutate({ rate }, { onSuccess: onDone }),
		isSaving: update.isPending,
	};
};
