import type { Connection, SyncResult } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type OwnSync, type SyncPhase, syncAdded, syncPhase } from "./connections.utils";

/** How often a screen asks again while a sync runs: the server notes its progress as it goes. */
const FOLLOW_EVERY_MS = 2_000;

/**
 * An account's connection to its broker, as the server describes it. Asked
 * again every 2 s while a sync runs (started here, on another device or by
 * the evening run), or while `following` — this screen's own sync is out.
 */
export const useConnection = (accountId: string, following = false) =>
	useQuery(
		orpc.connections.status.queryOptions({
			input: { accountId },
			refetchInterval: (query) =>
				following || query.state.data?.syncing ? FOLLOW_EVERY_MS : false,
		}),
	);

/**
 * Run a sync and refresh what it changed. `own` is set from the moment it is
 * asked for until the account's figures are refreshed and the status re-read.
 */
const useConnectionSync = (accountId: string) => {
	const client = useQueryClient();
	const refresh = useRefreshMoney();
	const sync = useMutation(orpc.connections.sync.mutationOptions());
	const [own, setOwn] = useState<OwnSync | null>(null);
	const status = orpc.connections.status.queryOptions({ input: { accountId } });
	return {
		pending: own !== null,
		own,
		run: async (): Promise<SyncResult> => {
			// The last sync known before this one: a newer one in the status means ours is done.
			const before = (await client.ensureQueryData(status)).lastSyncAt;
			setOwn({ before });
			try {
				const result = await sync.mutateAsync({ accountId });
				if (syncAdded(result) > 0) await refresh();
				return result;
			} finally {
				await client.invalidateQueries({ queryKey: status.queryKey });
				setOwn(null);
			}
		},
	};
};

/**
 * A sync this screen did not start (another device, the evening run) is seen
 * to end: refresh what it changed, as `run` does for this screen's own.
 */
const useRefreshAfterOtherSync = (connection: Connection | undefined, ownPending: boolean) => {
	const refresh = useRefreshMoney();
	const seen = useRef<number | null | undefined>(undefined);
	const lastSyncAt = connection?.lastSyncAt;
	const lastSync = connection?.lastSync;
	useEffect(() => {
		if (lastSyncAt === undefined) return;
		const before = seen.current;
		seen.current = lastSyncAt;
		if (before === undefined || before === lastSyncAt || ownPending) return;
		if (lastSync && syncAdded(lastSync) > 0) void refresh();
	}, [lastSyncAt, lastSync, ownPending, refresh]);
};

/**
 * What both sync screens need: the connection, followed while a sync runs;
 * this screen's own sync; and where things stand (`phase`) — progress while
 * one runs, the last result once it is in.
 */
export const useFollowedConnection = (
	accountId: string,
): {
	status: ReturnType<typeof useConnection>;
	sync: ReturnType<typeof useConnectionSync>;
	phase: SyncPhase;
} => {
	const sync = useConnectionSync(accountId);
	const status = useConnection(accountId, sync.pending);
	useRefreshAfterOtherSync(status.data, sync.pending);
	return { status, sync, phase: status.data ? syncPhase(status.data, sync.own) : "idle" };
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
