import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * What the sectors desk reads and writes. Every `sectors.*` call is for
 * Kosh's team only and counted against a per-minute limit, so searches wait
 * for a pause in the typing and need 2 letters or more.
 */

/** Every sector, what it is compared with, and how many traded shares are in it. */
export const useSectorList = (enabled: boolean) => useQuery(orpc.sectors.list.queryOptions({ enabled }));

/** Funds and shares Kosh prices, and funds from AMFI's list, to compare a sector with. */
export const useIndexSearch = (text: string | undefined) =>
	useQuery(
		orpc.sectors.searchIndex.queryOptions({
			input: { text: text ?? "" },
			enabled: text !== undefined,
			staleTime: 5 * 60_000,
		}),
	);

/** Shares by name, symbol or ISIN, with their sectors. */
export const useSectorShareSearch = (text: string | undefined) =>
	useQuery(orpc.sectors.searchShares.queryOptions({ input: { text: text ?? "" }, enabled: text !== undefined }));

/** After a change: the desk, and every figure on screen. */
const useRefreshDesk = () => {
	const queryClient = useQueryClient();
	const refreshMoney = useRefreshMoney();
	return useCallback(
		() => Promise.all([queryClient.invalidateQueries({ queryKey: orpc.sectors.key() }), refreshMoney()]),
		[queryClient, refreshMoney],
	);
};

export const useSetSectorIndex = () => {
	const refresh = useRefreshDesk();
	return useMutation(orpc.sectors.setIndex.mutationOptions({ onSuccess: () => refresh() }));
};

export const useSetShareSector = () => {
	const refresh = useRefreshDesk();
	return useMutation(orpc.sectors.setShare.mutationOptions({ onSuccess: () => refresh() }));
};
