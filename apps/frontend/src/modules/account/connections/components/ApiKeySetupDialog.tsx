import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconCopy } from "@connected-repo/ui-mui/kosh/icons";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { appSaveForBrokerZod, type ConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { connectionWords } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";

interface ApiKeySetupDialogProps {
	broker: ConnectableBroker;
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
 * Connect an account to its broker's API: how to make the API key at the
 * broker (with the exact redirect URL to paste), then the client id, key and
 * secret, checked against that broker's rules. Saving goes straight on to
 * the broker's login page; the broker sends the browser back to
 * /accounts/:id/connect when the person has logged in.
 */
export const ApiKeySetupDialog = ({ broker, open, onClose, accountId, redirectUrl, clientId }: ApiKeySetupDialogProps) => {
	const words = connectionWords(broker);
	const formId = useId();
	const snack = useSnack();
	const save = useMutation(orpc.connections.save.mutationOptions());
	const start = useMutation(orpc.connections.startLogin.mutationOptions());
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
			snack(words.setup.copied);
		} catch {
			snack(words.setup.copyFailed);
		}
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const parsed = appSaveForBrokerZod(broker).safeParse({ accountId, ...form });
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
			setFailure(errorWords(error, words.setup.failed));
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
			title={words.setup.title}
			subtitle={words.setup.subtitle}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{words.setup.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" size="large" disabled={busy}>
						{busy ? words.setup.saving : words.setup.submit}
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
						{words.setup.step1Title}
					</Typography>
					<Box component="ol" sx={{ m: 0, pl: 2.5, display: "flex", flexDirection: "column", gap: 0.5 }}>
						{words.setup.step1.map((step) => (
							<Typography component="li" variant="body2" key={step}>
								{step}
							</Typography>
						))}
					</Box>
				</Box>
				<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
					<TextField
						label={words.setup.redirectLabel}
						value={redirectUrl}
						slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }}
						onFocus={(event) => event.target.select()}
						fullWidth
					/>
					<Button variant="outlined" startIcon={<IconCopy />} onClick={() => void copy()} sx={{ mt: 0.5 }}>
						{words.setup.copy}
					</Button>
				</Box>

				<Typography component="h3" sx={{ fontWeight: 700 }}>
					{words.setup.step2Title}
				</Typography>
				{field("clientId", words.setup.clientId, words.setup.clientIdHelper)}
				{field("apiKey", words.setup.apiKey)}
				{field("apiSecret", words.setup.apiSecret, words.setup.secretHelper, true)}
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
