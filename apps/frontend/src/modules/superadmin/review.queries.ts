import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { ReviewFilter } from "./review.utils";

/**
 * What the review desk reads. Every `review.*` call is for Kosh's reviewers
 * only and counted against a per-minute limit, so searches wait for a pause
 * in the typing (see `useDebounced`) and results are kept a while.
 */

/** Whether the signed-in person is one of Kosh's reviewers. It changes only with a deploy. */
export const useCanReview = () =>
	useQuery(orpc.corporateActions.canReview.queryOptions({ staleTime: 30 * 60_000 }));

/** The actions in one state, narrowed by symbol, name or ISIN. */
export const useReviewList = (state: ReviewFilter, search: string | undefined, enabled: boolean) =>
	useQuery(
		orpc.corporateActions.review.list.queryOptions({
			input: { state, ...(search === undefined ? {} : { search }) },
			enabled,
			placeholderData: keepPreviousData,
		}),
	);

/** Listed shares to choose from: known to Kosh, or only listed so far. */
export const useShareSearch = (text: string | undefined) =>
	useQuery(
		orpc.corporateActions.review.searchShares.queryOptions({
			input: { text: text ?? "" },
			enabled: text !== undefined,
			staleTime: 5 * 60_000,
		}),
	);

/**
 * After a decision: the desk, what every account shows of its actions, the
 * questions and every figure — holdings everywhere follow a decision at once.
 */
export const useRefreshAfterDecision = () => {
	const refreshMoney = useRefreshMoney();
	const queryClient = useQueryClient();
	return useCallback(
		() =>
			Promise.all([
				refreshMoney(),
				queryClient.invalidateQueries({ queryKey: orpc.corporateActions.review.list.key() }),
				queryClient.invalidateQueries({ queryKey: orpc.corporateActions.forAccount.key() }),
			]),
		[refreshMoney, queryClient],
	);
};
