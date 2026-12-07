import { DEFAULT_PERIOD } from "@connected-repo/zod-schemas/kosh/money.zod";
import type { SetViewInput, View, ViewState } from "@connected-repo/zod-schemas/users/view.zod";
import { VIEW } from "@frontend/copy/view.copy";
import { notify } from "@frontend/utils/notify";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useRefreshMoney } from "./money.queries";
import type { Span } from "./span";

/**
 * How this person looks at their money on every page (`users.view`): the
 * period or the days picked, what it is compared with (the main baseline
 * first) and which kinds count. Kept with their login, so it follows them to
 * every device; changed in the header.
 */

const LOADING: View = { period: DEFAULT_PERIOD, range: null, baselines: [], kinds: ["equity", "commodity"] };

export const useView = (): ViewState & { isLoading: boolean } => {
	const query = useQuery(orpc.me.view.queryOptions({ staleTime: 5 * 60_000 }));
	return {
		view: query.data?.view ?? LOADING,
		baselines: query.data?.baselines ?? [],
		isLoading: query.isPending,
	};
};

/** The period, or the days picked, that every figure is over. */
export const useSpan = (): Span => {
	const { view } = useView();
	return { period: view.period, range: view.range };
};

/**
 * Change some of the view. The period, the days and the kinds change on
 * screen at once; new baselines show once the server has named them. Every
 * figure is read again after.
 */
export const useSetView = () => {
	const queryClient = useQueryClient();
	const refresh = useRefreshMoney();
	const key = orpc.me.view.queryKey();
	const update = useMutation(
		orpc.me.setView.mutationOptions({
			onMutate: async (input: SetViewInput) => {
				await queryClient.cancelQueries({ queryKey: key });
				const previous = queryClient.getQueryData<ViewState>(key);
				if (previous) {
					const { baselines: _picked, ...rest } = input;
					queryClient.setQueryData<ViewState>(key, { ...previous, view: { ...previous.view, ...rest } });
				}
				return { previous };
			},
			onSuccess: (saved, input) => {
				queryClient.setQueryData(key, saved);
				// The period and the days are in every query's input; the rest is read on the server.
				if (input.baselines || input.kinds) void refresh();
			},
			onError: (_error, _input, context) => {
				queryClient.setQueryData(key, context?.previous);
				notify(VIEW.failed);
			},
		}),
	);
	const set = useCallback((input: SetViewInput) => update.mutate(input), [update]);
	return { set, isSaving: update.isPending };
};

/** What could be compared with, for the letters typed (the usual ones for none). */
export const useBaselineSearch = (text: string, enabled: boolean) =>
	useQuery(
		orpc.me.baselineSearch.queryOptions({
			input: { text: text.trim() },
			enabled,
			staleTime: 60_000,
			placeholderData: keepPreviousData,
		}),
	);

/** Days dragged across on a chart become every page's days, until cleared in the header. */
export const usePickRange = () => {
	const { set } = useSetView();
	return useCallback((from: string, to: string) => set({ range: { from, to } }), [set]);
};
