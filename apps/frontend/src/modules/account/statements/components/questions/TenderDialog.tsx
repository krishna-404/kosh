import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Segmented } from "@connected-repo/ui-mui/kosh/Segmented";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Question, TenderKind } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { QUESTIONS } from "@frontend/copy/statements.copy";
import { type FormEvent, useId, useState } from "react";
import type { TenderSale } from "../../useStatementActions";

interface TenderDialogProps {
	open: boolean;
	question: Extract<Question, { kind: "holding_mismatch" }>;
	busy: boolean;
	onSave: (sale: TenderSale) => void;
	onClose: () => void;
}

const WORDS = QUESTIONS.tender;

/**
 * "Some of these went in a buyback or an offer": how many, at what price, on
 * which day — filled in from NSE's announcement where there is one, and from
 * the statement's shortfall.
 */
export const TenderDialog = ({ open, question, busy, onSave, onClose }: TenderDialogProps) => {
	const formId = useId();
	const held = Number(question.expected);
	const short = Math.max(0, held - Number(question.reported));
	const [kind, setKind] = useState<TenderKind>(question.offer?.kind ?? "buyback");
	const [quantity, setQuantity] = useState(String(short || ""));
	const [price, setPrice] = useState(question.offer?.price ? String(question.offer.price) : "");
	const [date, setDate] = useState(question.offer?.date ?? question.asOf);
	const [tried, setTried] = useState(false);

	const count = Number(quantity);
	const each = Number(price);
	const quantityProblem = !Number.isInteger(count) || count <= 0
		? WORDS.wholeShares
		: count > held
			? WORDS.tooMany(question.expected)
			: undefined;
	const priceProblem = !(each > 0) ? WORDS.badPrice : undefined;

	const submit = (event: FormEvent) => {
		event.preventDefault();
		setTried(true);
		if (quantityProblem || priceProblem || !date) return;
		onSave({ kind, date, quantity: count, price: each });
	};

	return (
		<ResponsiveDialog
			open={open}
			onClose={onClose}
			title={WORDS.title(question.symbol)}
			subtitle={WORDS.subtitle}
			maxWidth="xs"
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{WORDS.cancel}
					</Button>
					<Button variant="contained" type="submit" form={formId} disabled={busy}>
						{WORDS.save}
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
				<Segmented
					ariaLabel={WORDS.kind}
					value={kind}
					onChange={setKind}
					options={(Object.keys(WORDS.kinds) as TenderKind[]).map((k) => ({
						value: k,
						label: WORDS.kinds[k],
					}))}
				/>
				<TextField
					label={WORDS.quantity}
					value={quantity}
					onChange={(event) => setQuantity(event.target.value)}
					inputMode="numeric"
					error={tried && Boolean(quantityProblem)}
					helperText={tried ? quantityProblem : undefined}
					fullWidth
				/>
				<TextField
					label={WORDS.price}
					value={price}
					onChange={(event) => setPrice(event.target.value)}
					inputMode="decimal"
					error={tried && Boolean(priceProblem)}
					helperText={tried ? priceProblem : undefined}
					fullWidth
				/>
				<TextField
					label={WORDS.date}
					type="date"
					value={date}
					onChange={(event) => setDate(event.target.value)}
					helperText={WORDS.dateHelp}
					fullWidth
					slotProps={{ htmlInput: { max: question.asOf } }}
				/>
			</Box>
		</ResponsiveDialog>
	);
};
