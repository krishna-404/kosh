import type { SyncResult } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { syncAdded } from "./connections.utils";

/** An account's connection to its broker, as the server describes it. */
export const useConnection = (accountId: string) =>
	useQuery(orpc.connections.status.queryOptions({ input: { accountId } }));

/** Run a sync and refresh what it changed. Shared by the card and the page the broker returns to. */
export const useConnectionSync = (accountId: string) => {
	const client = useQueryClient();
	const refresh = useRefreshMoney();
	const sync = useMutation(orpc.connections.sync.mutationOptions());
	const status = orpc.connections.status.queryOptions({ input: { accountId } });
	return {
		pending: sync.isPending,
		run: async (): Promise<SyncResult> => {
			try {
				const result = await sync.mutateAsync({ accountId });
				if (syncAdded(result) > 0) await refresh();
				return result;
			} finally {
				await client.invalidateQueries({ queryKey: status.queryKey });
			}
		},
	};
};

/** Start the broker's login and send the browser there. Owners only (the server checks). */
export const useBrokerLogin = (accountId: string) => {
	const start = useMutation(orpc.connections.startLogin.mutationOptions());
	return {
		pending: start.isPending,
		run: async (): Promise<void> => {
			const { loginUrl } = await start.mutateAsync({ accountId });
			window.location.assign(loginUrl);
		},
	};
};
