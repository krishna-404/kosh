import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { FormControl, FormLabel } from "@connected-repo/ui-mui/form/FormControl";
import { InputAdornment } from "@connected-repo/ui-mui/form/InputAdornment";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { FilterChips } from "@connected-repo/ui-mui/kosh/FilterChips";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { ASSET_ENTRY_KINDS, type AssetEntryKind } from "@connected-repo/zod-schemas/kosh/assets.zod";
import { ASSETS } from "@frontend/copy/assets.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";
import { isDay, todayInIndia } from "../fees/fees.utils";
import { parseEntryAmount } from "./assets.utils";

interface AddEntryDialogProps {
	open: boolean;
	onClose: () => void;
	account: { id: string; label: string };
}

const PROBLEM = {
	empty: ASSETS.amountMissing,
	not_an_amount: ASSETS.notAmount,
	zero: ASSETS.amountZero,
} as const;

/** One thing that happened to something entered by hand: money in, out or paid, or its value on a day. */
export const AddEntryDialog = ({ open, onClose, account }: AddEntryDialogProps) => {
	const formId = useId();
	const snack = useSnack();
	const refresh = useRefreshMoney();
	const add = useMutation(orpc.assets.add.mutationOptions());
	const today = todayInIndia();

	const [kind, setKind] = useState<AssetEntryKind>("in");
	const [date, setDate] = useState(today);
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");
	const [problems, setProblems] = useState<{ date?: string; amount?: string }>({});
	const [failure, setFailure] = useState<string | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on opening only
	useEffect(() => {
		if (!open) return;
		setKind("in");
		setDate(today);
		setAmount("");
		setNote("");
		setProblems({});
		setFailure(null);
	}, [open]);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const parsed = parseEntryAmount(amount, kind);
		const wrong = {
			date: !isDay(date) ? ASSETS.dayMissing : date > today ? ASSETS.dayAhead : undefined,
			amount: parsed.ok ? undefined : PROBLEM[parsed.problem],
		};
		if (!parsed.ok || wrong.date) {
			setProblems(wrong);
			document.getElementById(`${formId}-${wrong.date ? "date" : "amount"}`)?.focus();
			return;
		}
		setFailure(null);
		try {
			const trimmed = note.trim();
			await add.mutateAsync({
				accountId: account.id,
				kind,
				date,
				amount: parsed.value,
				...(trimmed ? { note: trimmed } : {}),
			});
			await refresh();
			snack(ASSETS.saved);
			onClose();
		} catch (error) {
			setFailure(errorWords(error, ASSETS.failed));
		}
	};

	const busy = add.isPending;
	return (
		<ResponsiveDialog
			isDirty={amount !== "" || note.trim() !== ""}
			open={open}
			onClose={onClose}
			maxWidth="xs"
			title={ASSETS.add}
			subtitle={account.label}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{ASSETS.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" size="large" disabled={busy}>
						{ASSETS.save}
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
				<FormControl component="fieldset" sx={{ minWidth: 0 }}>
					<FormLabel component="legend" sx={{ mb: 0.75, p: 0 }}>
						{ASSETS.entryKind}
					</FormLabel>
					<FilterChips<AssetEntryKind>
						ariaLabel={ASSETS.entryKind}
						showCheck
						value={kind}
						onChange={(next) => {
							setKind(next);
							setProblems((was) => ({ ...was, amount: undefined }));
						}}
						options={ASSET_ENTRY_KINDS.map((value) => ({ value, label: ASSETS.entryKinds[value] }))}
					/>
					<Typography variant="body2" sx={{ mt: 1 }}>
						{ASSETS.entryHints[kind]}
					</Typography>
				</FormControl>
				<TextField
					id={`${formId}-date`}
					label={ASSETS.date}
					type="date"
					value={date}
					onChange={(event) => {
						setDate(event.target.value);
						setProblems((was) => ({ ...was, date: undefined }));
					}}
					error={Boolean(problems.date)}
					helperText={problems.date}
					fullWidth
					slotProps={{ htmlInput: { max: today } }}
				/>
				<TextField
					id={`${formId}-amount`}
					label={ASSETS.amount}
					value={amount}
					onChange={(event) => {
						setAmount(event.target.value);
						setProblems((was) => ({ ...was, amount: undefined }));
					}}
					error={Boolean(problems.amount)}
					helperText={problems.amount ?? (kind === "value" ? ASSETS.valueZero : undefined)}
					autoComplete="off"
					autoFocus
					fullWidth
					slotProps={{
						input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
						htmlInput: { inputMode: "decimal" },
					}}
				/>
				<TextField
					label={ASSETS.note}
					value={note}
					onChange={(event) => setNote(event.target.value)}
					autoComplete="off"
					fullWidth
					slotProps={{ htmlInput: { maxLength: 200 } }}
				/>
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
