import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * What the "Statements and questions" tab reads, one hook per list. All are
 * refetched by `useRefreshStatements()` after anything changes.
 */

/** What Kosh could not work out by itself for this account. */
export const useQuestions = (accountId: string) =>
	useQuery(orpc.questions.list.queryOptions({ input: { accountId } }));

/** Every upload so far, newest first — the undone ones too. */
export const useUploads = (accountId: string) =>
	useQuery(orpc.imports.list.queryOptions({ input: { accountId } }));

/** How complete the account's history is, and what is missing. */
export const useHistory = (accountId: string) =>
	useQuery(orpc.imports.history.queryOptions({ input: { accountId } }));

/** The splits, bonuses and mergers that touched the account: counted, or still being checked. */
export const useAccountActions = (accountId: string) =>
	useQuery(orpc.corporateActions.forAccount.queryOptions({ input: { accountId } }));

/**
 * Everything `useRefreshMoney()` refetches, and the actions that touched the
 * account — what each did to the holding follows the trades uploaded.
 */
export const useRefreshStatements = () => {
	const refreshMoney = useRefreshMoney();
	const queryClient = useQueryClient();
	return useCallback(
		() =>
			Promise.all([
				refreshMoney(),
				queryClient.invalidateQueries({ queryKey: orpc.corporateActions.forAccount.key() }),
			]),
		[refreshMoney, queryClient],
	);
};
