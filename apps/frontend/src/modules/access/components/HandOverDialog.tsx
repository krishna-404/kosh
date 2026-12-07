import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { HANDOVER, handoverWhat } from "@frontend/copy/handover.copy";
import { useHandovers, useRefreshPeople } from "@frontend/modules/access/people.queries";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";
import { ChoiceRows } from "./ChoiceRows";

/** What is being handed over: one account, or all of a holder's accounts. */
export interface HandOverSubject {
	kind: "account" | "holder";
	id: string;
	label: string;
}

type After = "step_off" | "keep_view";

interface HandOverDialogProps {
	/** Null means closed. */
	subject: HandOverSubject | null;
	onClose: () => void;
}

/**
 * Offer an account, or all of a holder's accounts, to someone else in Kosh.
 * They become an owner when they accept; the giver steps off or keeps view.
 * An offer already waiting on the same thing is shown, with a way to take it back.
 */
export const HandOverDialog = ({ subject, onClose }: HandOverDialogProps) => {
	const formId = useId();
	const snack = useSnack();
	const refresh = useRefreshPeople();
	const handovers = useHandovers();
	const offer = useMutation(orpc.handovers.offer.mutationOptions());
	const cancel = useMutation(orpc.handovers.cancel.mutationOptions());
	const busy = offer.isPending || cancel.isPending;

	// The last subject stays on screen while the dialog closes.
	const [shown, setShown] = useState(subject);
	const [email, setEmail] = useState("");
	const [after, setAfter] = useState<After>("step_off");
	const [missing, setMissing] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	useEffect(() => {
		if (!subject) return;
		setShown(subject);
		setEmail("");
		setAfter("step_off");
		setMissing(false);
		setFailure(null);
	}, [subject]);

	const what = shown ? handoverWhat(shown) : "";
	const waiting = shown
		? handovers.data?.find(
				(h) => h.direction === "out" && h.target.kind === shown.kind && h.target.id === shown.id,
			)
		: undefined;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!subject) return;
		const to = email.trim();
		if (!to) return setMissing(true);
		setFailure(null);
		try {
			await offer.mutateAsync({
				target: subject.kind === "account" ? { accountId: subject.id } : { personId: subject.id },
				email: to,
				keepView: after === "keep_view",
			});
			await refresh();
			snack(HANDOVER.offered(to));
			onClose();
		} catch (error) {
			setFailure(errorWords(error, HANDOVER.failed));
		}
	};

	const takeBack = async () => {
		if (!waiting) return;
		setFailure(null);
		try {
			await cancel.mutateAsync({ handoverId: waiting.id });
			await refresh();
			snack(HANDOVER.takenBack);
		} catch (error) {
			setFailure(errorWords(error, HANDOVER.takeBackFailed));
		}
	};

	return (
		<ResponsiveDialog
			open={subject !== null}
			onClose={onClose}
			title={HANDOVER.title(what)}
			maxWidth="xs"
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{HANDOVER.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" size="large" disabled={busy}>
						{HANDOVER.submit}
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
				<Typography variant="body2">{HANDOVER.lead}</Typography>
				{waiting && (
					<Banner
						action={
							<Button variant="outlined" onClick={() => void takeBack()} disabled={busy}>
								{HANDOVER.takeBack}
							</Button>
						}
					>
						{HANDOVER.waiting(what, waiting.to.name)}
					</Banner>
				)}
				<TextField
					label={HANDOVER.email}
					type="email"
					value={email}
					onChange={(event) => {
						setEmail(event.target.value);
						setMissing(false);
					}}
					error={missing}
					helperText={missing ? HANDOVER.emailMissing : HANDOVER.emailHint}
					autoFocus
					fullWidth
					autoComplete="off"
					slotProps={{ htmlInput: { maxLength: 320, inputMode: "email" } }}
				/>
				<ChoiceRows<After>
					label={HANDOVER.afterLabel}
					name="handover-after"
					value={after}
					onChange={setAfter}
					options={[
						{ value: "step_off", title: HANDOVER.stepOff, hint: HANDOVER.stepOffHint },
						{ value: "keep_view", title: HANDOVER.keepView, hint: HANDOVER.keepViewHint },
					]}
				/>
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
