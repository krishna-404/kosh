import type { Period, Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * The money figures, one hook per question. Every one takes the scope (which
 * accounts) and, where it matters, the period — the same pair the address
 * carries (see `scope.ts`). While a new scope or period loads, the figures
 * already on screen stay put (`isPlaceholderData` says they are the old ones).
 */

/** Value, return, the same money elsewhere, how the money moved. */
export const useReturns = (scope: Scope, period: Period = "all") =>
	useQuery(orpc.money.returns.queryOptions({ input: { scope, period }, placeholderData: keepPreviousData }));

/** Each script against the person's baseline on its own buys and sells. */
export const useHoldings = (scope: Scope, includeSold = false) =>
	useQuery(orpc.money.holdings.queryOptions({ input: { scope, includeSold }, placeholderData: keepPreviousData }));

/** The latest day, week, month, quarter and year: the selection and each script against the baseline. */
export const useMoves = (scope: Scope) =>
	useQuery(orpc.money.moves.queryOptions({ input: { scope }, placeholderData: keepPreviousData }));

/** Every script sold, against the same shares kept instead: what selling saved or cost. */
export const useSold = (scope: Scope) =>
	useQuery(orpc.money.sold.queryOptions({ input: { scope }, placeholderData: keepPreviousData }));

/** One script: where it is held, its trades, its price. */
export const useScript = (instrumentId: string | undefined, scope: Scope) =>
	useQuery(
		orpc.money.script.queryOptions({
			input: { instrumentId: instrumentId ?? "", scope },
			enabled: Boolean(instrumentId),
		}),
	);

/** What trading and keeping the demat accounts cost: by kind, financial year and share. */
export const useCharges = (scope: Scope, period: Period = "all") =>
	useQuery(orpc.money.charges.queryOptions({ input: { scope, period }, placeholderData: keepPreviousData }));

/** F&O, kept apart from shares: its result by financial year, underlying and charge. */
export const useFno = (scope: Scope, period: Period = "all") =>
	useQuery(orpc.money.fno.queryOptions({ input: { scope, period }, placeholderData: keepPreviousData }));

/** The caller's groups, each judged on its own money. */
export const useGroupsCompared = (period: Period = "all") =>
	useQuery(orpc.money.groups.queryOptions({ input: { period }, placeholderData: keepPreviousData }));

/** One group's deposits and withdrawals, run through the others' returns. */
export const useWhatIf = (groupId: string | null, period: Period = "all") =>
	useQuery(
		orpc.money.whatIf.queryOptions({
			input: { groupId: groupId ?? "", period },
			enabled: groupId !== null,
			placeholderData: keepPreviousData,
		}),
	);

/** How fresh prices are — shown wherever a figure depends on them. */
export const useMarketStatus = () => useQuery(orpc.money.market.queryOptions());

/**
 * After anything that changes what the figures are built from — an upload,
 * an undo, an answer, a fee set —
 * refetch every figure on screen, the questions, the uploads, dividends,
 * fees and the lists that carry values.
 */
export const useRefreshMoney = () => {
	const queryClient = useQueryClient();
	return useCallback(
		() =>
			Promise.all(
				[
					orpc.money,
					orpc.questions,
					orpc.imports,
					orpc.ledger,
					orpc.dividends,
					orpc.corporateActions,
					orpc.fees,
					orpc.portfolio,
					orpc.activity,
				].map((router) =>
					queryClient.invalidateQueries({ queryKey: router.key() }),
				),
			),
		[queryClient],
	);
};
