import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import type { ReviewItem, ShareRef } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { kindWord, REVIEW } from "@frontend/copy/corporate_actions.copy";
import { refusalWords } from "@frontend/modules/account/fees/fees.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import type { Terms } from "./review.utils";

/** How a decision went: done, or the server's words for why not (shown in the dialog). */
export type DecisionResult = { ok: true } | { ok: false; reason: string };

export interface ReviewDecisions {
	/** "It applies", with the terms the reviewer read. */
	applies: (item: ReviewItem, terms: Terms) => Promise<DecisionResult>;
	/** "Rejected" or "kept for the record" — with what settled it. */
	settle: (item: ReviewItem, verdict: "rejected" | "info", note: string) => Promise<DecisionResult>;
	/** An action no feed carries, on the share chosen. */
	create: (share: ShareRef, terms: Terms) => Promise<DecisionResult>;
	busy: boolean;
}

/**
 * Every decision the desk makes, each refreshing what it changes — the desk,
 * every account's actions, the questions, the figures — and saying so.
 */
export const useReviewDecisions = (): ReviewDecisions => {
	const snack = useSnack();
	const refresh = useRefreshMoney();
	const decide = useMutation(orpc.corporateActions.review.decide.mutationOptions());
	const create = useMutation(orpc.corporateActions.review.create.mutationOptions());

	const run = async (work: () => Promise<unknown>, done: string): Promise<DecisionResult> => {
		try {
			await work();
			await refresh();
			snack(done);
			return { ok: true };
		} catch (error) {
			// Often another reviewer got there first: show what is true now.
			void refresh();
			return { ok: false, reason: refusalWords(error, REVIEW.failed) };
		}
	};

	return {
		applies: (item, terms) =>
			run(
				() => decide.mutateAsync({ verdict: "applies", actionId: item.actionId, ...terms }),
				REVIEW.done.applies(kindWord(terms.actionType), item.share.symbol),
			),
		settle: (item, verdict, note) =>
			run(
				() => decide.mutateAsync({ verdict, actionId: item.actionId, note: note.trim() }),
				verdict === "rejected"
					? REVIEW.done.rejected(item.share.symbol)
					: REVIEW.done.info(item.share.symbol),
			),
		create: (share, terms) =>
			run(
				() => create.mutateAsync({ instrumentId: share.id, ...terms }),
				REVIEW.done.created(kindWord(terms.actionType), share.symbol),
			),
		busy: decide.isPending || create.isPending,
	};
};
