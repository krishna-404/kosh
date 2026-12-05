import { formatDate } from "@connected-repo/ui-mui/format/date";
import { type Snack, useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { countedTotal, rupees, scriptName } from "./dividends.utils";

/** What reached the bank, as the server takes it. */
export interface DividendReceipt {
	receivedAmount: string;
	receivedOn: string;
	bankReference?: string;
}

/** How a call from a dialog ended — the dialog shows the refusal itself, in the server's words. */
export type Outcome = { ok: true } | { ok: false; error: unknown };

/**
 * Everything the panel can record. None of it changes returns (they count
 * the announcement); each call still refreshes every figure and list, and
 * says what happened in a snackbar. Where the dividend had nothing recorded
 * before, the snackbar offers Undo — clearing puts it back exactly.
 */
interface DividendActions {
	/** Something is being saved: every button waits for it. */
	busy: boolean;
	/** "Mark all as arrived as announced": every one not recorded yet. */
	markAllArrived: (open: readonly Dividend[]) => Promise<boolean>;
	/** This one arrived as announced. */
	arrived: (dividend: Dividend) => Promise<boolean>;
	/** "It hasn't come" — to follow up. */
	missing: (dividend: Dividend) => Promise<boolean>;
	/** Clear what was recorded: back to not recorded. */
	clear: (dividend: Dividend) => Promise<boolean>;
	receipt: (dividend: Dividend, receipt: DividendReceipt) => Promise<Outcome>;
}

/**
 * The mutations live here, with the panel, rather than in each row or
 * dialog: an answer redraws its row and closes its dialog, and the
 * snackbar's Undo must still work after that.
 */
export const useDividendActions = (accountId: string): DividendActions => {
	const snack = useSnack();
	const refresh = useRefreshMoney();
	const [inFlight, setInFlight] = useState(0);

	const received = useMutation(orpc.dividends.received.mutationOptions());
	const receipt = useMutation(orpc.dividends.receipt.mutationOptions());
	const missing = useMutation(orpc.dividends.missing.mutationOptions());
	const reopen = useMutation(orpc.dividends.reopen.mutationOptions());

	/** Do it, then refresh every figure and list that shows dividends. */
	const attempt = async <T>(
		work: () => Promise<T>,
	): Promise<{ ok: true; result: T } | { ok: false; error: unknown }> => {
		setInFlight((n) => n + 1);
		try {
			const result = await work();
			await refresh();
			return { ok: true, result };
		} catch (error) {
			// Often someone else got there first: show what is true now.
			void refresh();
			return { ok: false, error };
		} finally {
			setInFlight((n) => n - 1);
		}
	};

	/** The same, and say what happened. */
	const run = async <T>(
		work: () => Promise<T>,
		done: (result: T) => Snack | string,
		failed: string,
	): Promise<boolean> => {
		const outcome = await attempt(work);
		snack(outcome.ok ? done(outcome.result) : errorWords(outcome.error, failed));
		return outcome.ok;
	};

	/** A snackbar whose Undo clears one dividend again — offered only where it had nothing recorded before. */
	const undoable = (message: string, dividend: Dividend): Snack | string =>
		dividend.state !== "open"
			? message
			: {
					message,
					actionLabel: D.act.undo,
					onAction: () =>
						void run(
							() => reopen.mutateAsync({ dividendId: dividend.id }),
							() => D.snack.undone,
							D.undoFailed,
						),
				};

	/** One after another, so a failure part-way leaves the rest as they were; returns how many could not be undone. */
	const reopenEach = async (dividendIds: readonly string[]): Promise<number> => {
		let failed = 0;
		for (const dividendId of dividendIds) {
			try {
				await reopen.mutateAsync({ dividendId });
			} catch {
				failed++;
			}
		}
		return failed;
	};

	return {
		busy: inFlight > 0,

		markAllArrived: (open) =>
			run(
				() => received.mutateAsync({ accountId }),
				({ marked }) => {
					// Someone else may have recorded some in the meantime; then the list on
					// screen is not what was marked, and its total and ids are not offered.
					const asShown = marked === open.length && marked > 0;
					const message = D.snack.allArrived(marked, asShown ? rupees(countedTotal(open)) : null);
					if (!asShown) return message;
					const ids = open.map((d) => d.id);
					return {
						message,
						actionLabel: D.act.undo,
						onAction: () =>
							void run(
								() => reopenEach(ids),
								(failed) =>
									failed === 0 ? D.snack.undoneAll(ids.length) : D.snack.undoneSome(failed),
								D.undoFailed,
							),
					};
				},
				D.markFailed,
			),

		arrived: (dividend) =>
			run(
				() => received.mutateAsync({ accountId, dividendIds: [dividend.id] }),
				({ marked }) =>
					marked === 0
						? D.snack.alreadyRecorded(scriptName(dividend))
						: undoable(D.snack.arrived(scriptName(dividend), rupees(dividend.amount)), dividend),
				D.markFailed,
			),

		missing: (dividend) =>
			run(
				() => missing.mutateAsync({ dividendId: dividend.id }),
				() => undoable(D.snack.missing(scriptName(dividend)), dividend),
				D.missingFailed,
			),

		clear: (dividend) =>
			run(
				() => reopen.mutateAsync({ dividendId: dividend.id }),
				() => D.snack.cleared(scriptName(dividend)),
				D.clearFailed,
			),

		receipt: async (dividend, answer) => {
			const outcome = await attempt(() =>
				receipt.mutateAsync({ dividendId: dividend.id, ...answer }),
			);
			if (!outcome.ok) return outcome;
			snack(
				undoable(
					D.snack.recorded(
						scriptName(dividend),
						rupees(answer.receivedAmount),
						formatDate(answer.receivedOn),
					),
					dividend,
				),
			);
			return { ok: true };
		},
	};
};
