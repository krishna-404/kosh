import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import type { StatementPreview } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { UPLOAD } from "@frontend/copy/statements.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { fileProblem, fileToBase64, inOrder, isUsableDay } from "./statements.utils";
import type { StatementActions } from "./useStatementActions";

/** Where an upload stands. Nothing is saved before `apply`. */
export type UploadStep =
	| { step: "idle" }
	/** The file is being read and sent for checking. */
	| { step: "reading"; fileName: string }
	/** Kosh has said what the file holds and what adding it would do. */
	| {
			step: "checked";
			fileName: string;
			contentBase64: string;
			preview: StatementPreview;
			/** A holdings statement that does not say its day: the person gives it. */
			needsDate: boolean;
			asOf: string;
	  }
	/** The file never reached a verdict: too big, empty, or the request failed. */
	| { step: "failed"; fileName: string; message: string };

export interface UploadFlow {
	state: UploadStep;
	/** Where this file stands among several chosen together; null for one. */
	position: { index: number; total: number } | null;
	/** Files still to come after this one. */
	remaining: number;
	/** Checking again (after a date was given) or adding the lines. */
	busy: "checking" | "adding" | null;
	/** Why adding failed, when it did. */
	applyError: string | null;
	/** One file or several: several are checked and added one after another. */
	choose: (files: File[]) => void;
	setAsOf: (date: string) => void;
	apply: () => void;
	/** Leave this file out and go on to the next. */
	skip: () => void;
	/** Stop: this file and any still to come are left out. */
	close: () => void;
}


/**
 * One upload from file to ledger: read the file, ask the server what it
 * holds (`imports/preview`, which changes nothing), and only on the
 * person's say-so put it in (`imports/apply`). Afterwards a snackbar says
 * what was added and offers Undo. Several files chosen together go the same
 * way one after another: each is checked only once the one before is in, so
 * it is checked against the ledger as it then stands.
 */
export const useUploadFlow = (
	accountId: string,
	actions: StatementActions,
	/** Called once a file is in, with how many questions it raised. */
	onAdded?: (questions: number) => void,
): UploadFlow => {
	const snack = useSnack();
	const refresh = useRefreshMoney();
	const preview = useMutation(orpc.imports.preview.mutationOptions());
	const applyStatement = useMutation(orpc.imports.apply.mutationOptions());

	const [state, setState] = useState<UploadStep>({ step: "idle" });
	const [busy, setBusy] = useState<UploadFlow["busy"]>(null);
	const [applyError, setApplyError] = useState<string | null>(null);
	// Each file chosen gets a number; an answer for an older one is dropped.
	const turn = useRef(0);
	// The files chosen with this one that are still to come, and the questions those added raised.
	const pending = useRef<File[]>([]);
	const raised = useRef<number | null>(null);
	const [position, setPosition] = useState<UploadFlow["position"]>(null);
	const told = useRef(onAdded);
	told.current = onAdded;

	const close = useCallback(() => {
		turn.current += 1;
		pending.current = [];
		setPosition(null);
		setState({ step: "idle" });
		setBusy(null);
		setApplyError(null);
		const questions = raised.current;
		raised.current = null;
		if (questions !== null) told.current?.(questions);
	}, []);

	const start = (file: File) => {
		const mine = ++turn.current;
		const fileName = file.name.trim().slice(0, 255) || UPLOAD.fallbackName;
		setApplyError(null);
		setBusy(null);
		const problem = fileProblem(file);
		if (problem)
			return setState({
				step: "failed",
				fileName,
				message: problem === "empty" ? UPLOAD.emptyFile : UPLOAD.tooBig,
			});
		setState({ step: "reading", fileName });
		void (async () => {
			let contentBase64: string;
			try {
				contentBase64 = await fileToBase64(file);
			} catch {
				if (mine === turn.current) setState({ step: "failed", fileName, message: UPLOAD.readFailed });
				return;
			}
			try {
				const result = await preview.mutateAsync({ accountId, fileName, contentBase64 });
				if (mine === turn.current)
					setState({
						step: "checked",
						fileName,
						contentBase64,
						preview: result,
						needsDate: result.problem?.code === "needs_date",
						asOf: "",
					});
			} catch (error) {
				if (mine === turn.current)
					setState({ step: "failed", fileName, message: errorWords(error, UPLOAD.previewFailed) });
			}
		})();
	};

	const choose = (files: File[]) => {
		const ordered = inOrder(files);
		const [first, ...rest] = ordered;
		if (!first) return;
		pending.current = rest;
		raised.current = null;
		setPosition(ordered.length > 1 ? { index: 1, total: ordered.length } : null);
		start(first);
	};

	const skip = () => {
		const next = pending.current.shift();
		if (!next) return close();
		setPosition((was) => (was ? { ...was, index: was.index + 1 } : null));
		start(next);
	};

	const setAsOf = (date: string) => {
		if (state.step !== "checked") return;
		const checked = state;
		setState({ ...checked, asOf: date });
		if (!isUsableDay(date)) return;
		const mine = turn.current;
		setBusy("checking");
		void (async () => {
			try {
				const result = await preview.mutateAsync({
					accountId,
					fileName: checked.fileName,
					contentBase64: checked.contentBase64,
					asOf: date,
				});
				if (mine === turn.current) setState({ ...checked, asOf: date, preview: result });
			} catch (error) {
				if (mine === turn.current) setApplyError(errorWords(error, UPLOAD.previewFailed));
			} finally {
				if (mine === turn.current) setBusy(null);
			}
		})();
	};

	const apply = () => {
		if (state.step !== "checked" || !state.preview.canApply || busy) return;
		if (state.needsDate && !isUsableDay(state.asOf)) return;
		const checked = state;
		const mine = turn.current;
		setBusy("adding");
		setApplyError(null);
		void (async () => {
			try {
				const applied = await applyStatement.mutateAsync({
					accountId,
					fileName: checked.fileName,
					contentBase64: checked.contentBase64,
					...(checked.needsDate ? { asOf: checked.asOf } : {}),
				});
				await refresh();
				snack({
					message: UPLOAD.added(checked.fileName, applied.added, applied.questions),
					actionLabel: UPLOAD.undo,
					onAction: () =>
						void actions.undoUpload({ batchId: applied.batchId, fileName: checked.fileName, added: applied.added }),
				});
				// Stopped while it went in: it is in all the same, so its questions are told.
				if (mine !== turn.current) return told.current?.(applied.questions);
				raised.current = (raised.current ?? 0) + applied.questions;
				skip();
			} catch (error) {
				if (mine !== turn.current) return;
				setApplyError(errorWords(error, UPLOAD.applyFailed));
				setBusy(null);
			}
		})();
	};

	return {
		state,
		position,
		remaining: pending.current.length,
		busy,
		applyError,
		choose,
		setAsOf,
		apply,
		skip,
		close,
	};
};
