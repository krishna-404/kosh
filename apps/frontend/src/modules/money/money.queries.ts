import type { DateRange, Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Span } from "./span";

/**
 * The money figures, one hook per question. Every one takes the scope (which
 * accounts, from the address: `scope.ts`) and, where it matters, the span
 * (the header's period or days picked: `view.queries.ts`). While a new scope or period loads, the figures
 * already on screen stay put (`isPlaceholderData` says they are the old ones).
 */

/** Value, return, the same money elsewhere, how the money moved. */
export const useReturns = (scope: Scope, span: Span) =>
	useQuery(orpc.money.returns.queryOptions({ input: { scope, ...span }, placeholderData: keepPreviousData }));

/**
 * Each script over the span against the person's baseline on the same money;
 * with `includeSold`, those no longer held that were held in the span too.
 */
export const useHoldings = (scope: Scope, span: Span, includeSold = false) =>
	useQuery(
		orpc.money.holdings.queryOptions({ input: { scope, ...span, includeSold }, placeholderData: keepPreviousData }),
	);

/** Every period the header offers, and the days picked: the selection and each script against the main baseline. */
export const useMoves = (scope: Scope, range: DateRange | null = null) =>
	useQuery(orpc.money.moves.queryOptions({ input: { scope, range }, placeholderData: keepPreviousData }));

/** What is held now by sector, each against the main baseline (and its own index) over the span. */
export const useSectors = (scope: Scope, span: Span, enabled = true) =>
	useQuery(
		orpc.money.sectors.queryOptions({ input: { scope, ...span }, enabled, placeholderData: keepPreviousData }),
	);

/** What the money made or lost over the span, and where: the parts, by sector, by script. */
export const usePnl = (scope: Scope, span: Span) =>
	useQuery(orpc.money.pnl.queryOptions({ input: { scope, ...span }, placeholderData: keepPreviousData }));

/** Every script sold in the span: whether it made money, and whether it beat the baseline while held. */
export const useSold = (scope: Scope, span: Span) =>
	useQuery(orpc.money.sold.queryOptions({ input: { scope, ...span }, placeholderData: keepPreviousData }));

/** One script: its figures and price over the span, where it is held, everything that happened to it. */
export const useScript = (instrumentId: string | undefined, scope: Scope, span: Span) =>
	useQuery(
		orpc.money.script.queryOptions({
			input: { instrumentId: instrumentId ?? "", scope, ...span },
			enabled: Boolean(instrumentId),
		}),
	);

/** What trading and keeping the demat accounts cost: by kind, financial year and share. */
export const useCharges = (scope: Scope, span: Span) =>
	useQuery(orpc.money.charges.queryOptions({ input: { scope, ...span }, placeholderData: keepPreviousData }));

/** F&O, kept apart from shares: its result by financial year, underlying and charge. */
export const useFno = (scope: Scope, span: Span) =>
	useQuery(orpc.money.fno.queryOptions({ input: { scope, ...span }, placeholderData: keepPreviousData }));

/** The caller's groups, each judged on its own money. */
export const useGroupsCompared = (span: Span) =>
	useQuery(orpc.money.groups.queryOptions({ input: span, placeholderData: keepPreviousData }));

/** One group's deposits and withdrawals, run through the others' returns. */
export const useWhatIf = (groupId: string | null, span: Span) =>
	useQuery(
		orpc.money.whatIf.queryOptions({
			input: { groupId: groupId ?? "", ...span },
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
