import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { ReviewItem } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { REVIEW } from "@frontend/copy/corporate_actions.copy";
import { type FormEvent, useEffect, useId, useState } from "react";
import { itemHeadline, noteProblem } from "../review.utils";
import type { ReviewDecisions } from "../useReviewDecisions";

interface NoteDialogProps {
	open: boolean;
	onClose: () => void;
	item: ReviewItem | null;
	/** Rejected: it stops counting · info: kept for the record, changes nothing. */
	verdict: "rejected" | "info";
	decisions: ReviewDecisions;
}

/** "Reject…" or "Record only…": the reviewer says what settles it, and that is kept with the decision. */
export const NoteDialog = ({ open, onClose, item, verdict, decisions }: NoteDialogProps) => {
	const formId = useId();
	const noteId = `${formId}-note`;
	const [note, setNote] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [failure, setFailure] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		setNote("");
		setProblem(null);
		setFailure(null);
	}, [open]);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!item) return;
		const missing = noteProblem(note);
		if (missing) {
			setProblem(missing);
			document.getElementById(noteId)?.focus();
			return;
		}
		setFailure(null);
		const result = await decisions.settle(item, verdict, note);
		if (result.ok) onClose();
		else setFailure(result.reason);
	};

	const rejecting = verdict === "rejected";
	const symbol = item?.share.symbol ?? "";
	const busy = decisions.busy;

	return (
		<ResponsiveDialog
			open={open}
			onClose={onClose}
			maxWidth="xs"
			title={rejecting ? REVIEW.note.rejectTitle(symbol) : REVIEW.note.infoTitle(symbol)}
			subtitle={item ? itemHeadline(item) : undefined}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{REVIEW.note.cancel}
					</Button>
					<Button
						type="submit"
						form={formId}
						variant="contained"
						color={rejecting ? "error" : "primary"}
						disabled={busy}
					>
						{rejecting ? REVIEW.note.reject : REVIEW.note.info}
					</Button>
				</>
			}
		>
			<Box
				component="form"
				id={formId}
				noValidate
				onSubmit={submit}
				sx={{ display: "flex", flexDirection: "column", gap: 2 }}
			>
				<Typography color="text.secondary">
					{rejecting ? REVIEW.note.rejectBody : REVIEW.note.infoBody}
				</Typography>
				<TextField
					id={noteId}
					label={REVIEW.note.label}
					value={note}
					onChange={(event) => {
						setNote(event.target.value);
						setProblem(null);
					}}
					error={problem !== null}
					helperText={problem ?? REVIEW.note.helper}
					multiline
					minRows={2}
					fullWidth
					slotProps={{ htmlInput: { maxLength: 1000 } }}
				/>
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
