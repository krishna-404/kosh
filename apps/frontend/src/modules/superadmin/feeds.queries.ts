import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useQuery } from "@tanstack/react-query";

/** Kosh's team's view of its feeds; read again every few minutes while open. */
export const useFeeds = (enabled: boolean) =>
	useQuery(orpc.team.feeds.queryOptions({ enabled, refetchInterval: 5 * 60_000 }));
