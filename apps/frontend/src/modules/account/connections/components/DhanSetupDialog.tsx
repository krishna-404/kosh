import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconCopy } from "@connected-repo/ui-mui/kosh/icons";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { dhanAppSaveZod } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { DHAN } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";

interface DhanSetupDialogProps {
	open: boolean;
	onClose: () => void;
	accountId: string;
	redirectUrl: string;
	/** The client id already saved, to start from. */
	clientId: string | null;
}

type Field = "clientId" | "apiKey" | "apiSecret";
const EMPTY = { clientId: "", apiKey: "", apiSecret: "" };

/**
 * Connect a Dhan account: how to make the API key on Dhan (with the exact
 * redirect URL to paste), then the client id, key and secret. Saving goes
 * straight on to Dhan's login page; Dhan sends the browser back to
 * /accounts/:id/dhan when the person has logged in.
 */
export const DhanSetupDialog = ({ open, onClose, accountId, redirectUrl, clientId }: DhanSetupDialogProps) => {
	const formId = useId();
	const snack = useSnack();
	const save = useMutation(orpc.connections.dhanSave.mutationOptions());
	const start = useMutation(orpc.connections.dhanStartLogin.mutationOptions());
	const [form, setForm] = useState({ ...EMPTY, clientId: clientId ?? "" });
	const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
	const [failure, setFailure] = useState<string | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on opening only
	useEffect(() => {
		if (!open) return;
		setForm({ ...EMPTY, clientId: clientId ?? "" });
		setProblems({});
		setFailure(null);
	}, [open]);

	const change = (field: Field, value: string) => {
		setForm((was) => ({ ...was, [field]: value }));
		setProblems((was) => ({ ...was, [field]: undefined }));
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(redirectUrl);
			snack(DHAN.setup.copied);
		} catch {
			snack(DHAN.setup.copyFailed);
		}
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const parsed = dhanAppSaveZod.safeParse({ accountId, ...form });
		if (!parsed.success) {
			const next: Partial<Record<Field, string>> = {};
			for (const issue of parsed.error.issues) {
				const field = issue.path[0];
				if ((field === "clientId" || field === "apiKey" || field === "apiSecret") && !next[field])
					next[field] = issue.message;
			}
			setProblems(next);
			const first = (["clientId", "apiKey", "apiSecret"] as const).find((f) => next[f]);
			if (first) document.getElementById(`${formId}-${first}`)?.focus();
			return;
		}
		setFailure(null);
		try {
			await save.mutateAsync(parsed.data);
			const { loginUrl } = await start.mutateAsync({ accountId });
			window.location.assign(loginUrl);
		} catch (error) {
			setFailure(errorWords(error, DHAN.setup.failed));
		}
	};

	const busy = save.isPending || start.isPending;
	const field = (name: Field, label: string, helper?: string, secret = false) => (
		<TextField
			id={`${formId}-${name}`}
			label={label}
			value={form[name]}
			onChange={(event) => change(name, event.target.value)}
			error={Boolean(problems[name])}
			helperText={problems[name] ?? helper}
			autoComplete="off"
			type={secret ? "password" : "text"}
			slotProps={{ htmlInput: { spellCheck: false, ...(name === "clientId" ? { inputMode: "numeric" } : {}) } }}
			fullWidth
		/>
	);

	return (
		<ResponsiveDialog
			open={open}
			onClose={onClose}
			title={DHAN.setup.title}
			subtitle={DHAN.setup.subtitle}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{DHAN.setup.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" size="large" disabled={busy}>
						{busy ? DHAN.setup.saving : DHAN.setup.submit}
					</Button>
				</>
			}
		>
			<Box
				component="form"
				id={formId}
				noValidate
				onSubmit={submit}
				sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}
			>
				<Box>
					<Typography component="h3" sx={{ fontWeight: 700, mb: 0.75 }}>
						{DHAN.setup.step1Title}
					</Typography>
					<Box component="ol" sx={{ m: 0, pl: 2.5, display: "flex", flexDirection: "column", gap: 0.5 }}>
						{DHAN.setup.step1.map((step) => (
							<Typography component="li" variant="body2" key={step}>
								{step}
							</Typography>
						))}
					</Box>
				</Box>
				<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
					<TextField
						label={DHAN.setup.redirectLabel}
						value={redirectUrl}
						slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }}
						onFocus={(event) => event.target.select()}
						fullWidth
					/>
					<Button variant="outlined" startIcon={<IconCopy />} onClick={() => void copy()} sx={{ mt: 0.5 }}>
						{DHAN.setup.copy}
					</Button>
				</Box>

				<Typography component="h3" sx={{ fontWeight: 700 }}>
					{DHAN.setup.step2Title}
				</Typography>
				{field("clientId", DHAN.setup.clientId, DHAN.setup.clientIdHelper)}
				{field("apiKey", DHAN.setup.apiKey)}
				{field("apiSecret", DHAN.setup.apiSecret, DHAN.setup.secretHelper, true)}
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
