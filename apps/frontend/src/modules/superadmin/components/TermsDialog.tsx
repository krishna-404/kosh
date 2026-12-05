import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { InputAdornment } from "@connected-repo/ui-mui/form/InputAdornment";
import { MenuItem } from "@connected-repo/ui-mui/form/MenuItem";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import {
	HOLDING_ACTIONS,
	type HoldingAction,
	type ReviewItem,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { HOLDING_KIND, REVIEW } from "@frontend/copy/corporate_actions.copy";
import { type FormEvent, useEffect, useId, useState } from "react";
import {
	cancelsShares,
	factorWords,
	itemHeadline,
	needsCounterpart,
	parseFactor,
	type TermsField,
	type TermsForm,
	type TermsProblems,
	termsFormFrom,
	termsFrom,
} from "../review.utils";
import type { ReviewDecisions } from "../useReviewDecisions";
import { SharePicker } from "./SharePicker";

interface TermsDialogProps {
	open: boolean;
	onClose: () => void;
	/** The action being decided; null for a new one. */
	item: ReviewItem | null;
	decisions: ReviewDecisions;
}

/** The order the form's fields come in, for moving the focus to the first that needs fixing. */
const FIELD_ORDER: readonly TermsField[] = [
	"share",
	"actionType",
	"exDate",
	"factor",
	"counterpart",
	"costPercent",
	"note",
];
const decimalKeys = { inputMode: "decimal" } as const;

/**
 * The terms of an action as the reviewer read them: the kind, the ex-date,
 * what one share becomes, the other company for a merger or demerger and
 * the share of the cost a demerger moves, and what was read. Starts from
 * what Kosh has; "It applies" changes holdings everywhere at once. For a
 * new action the share is chosen first.
 */
export const TermsDialog = ({ open, onClose, item, decisions }: TermsDialogProps) => {
	const formId = useId();
	const [form, setForm] = useState<TermsForm>(() => termsFormFrom(item));
	const [problems, setProblems] = useState<TermsProblems>({});
	const [failure, setFailure] = useState<string | null>(null);

	// Start from the item each time it opens — not on a refetch while it is open.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on opening only
	useEffect(() => {
		if (!open) return;
		setForm(termsFormFrom(item));
		setProblems({});
		setFailure(null);
	}, [open]);

	const change = <Field extends TermsField>(field: Field, value: TermsForm[Field]) => {
		setForm((was) => ({ ...was, [field]: value }));
		setProblems((was) => ({ ...was, [field]: undefined }));
	};
	const fieldId = (field: TermsField) => `${formId}-${field}`;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const built = termsFrom(form);
		if (!built.ok) {
			setProblems(built.problems);
			const first = FIELD_ORDER.find((field) => built.problems[field]);
			if (first) document.getElementById(fieldId(first))?.focus();
			return;
		}
		setFailure(null);
		const result = item
			? await decisions.applies(item, built.terms)
			: await decisions.create(built.share, built.terms);
		if (result.ok) onClose();
		else setFailure(result.reason);
	};

	const kind = form.actionType;
	const factor = parseFactor(form.factor);
	const counterpartSymbol = form.counterpart?.symbol ?? null;
	const factorLabel =
		kind === "merger"
			? REVIEW.terms.factorMerger
			: kind === "demerger"
				? REVIEW.terms.factorDemerger
				: REVIEW.terms.factor;
	const busy = decisions.busy;

	return (
		<ResponsiveDialog
			open={open}
			onClose={onClose}
			title={item ? REVIEW.terms.titleDecide(item.share.symbol) : REVIEW.terms.titleNew}
			subtitle={item ? itemHeadline(item) : REVIEW.terms.subtitleNew}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={busy}>
						{REVIEW.terms.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" size="large" disabled={busy}>
						{busy ? REVIEW.terms.saving : item ? REVIEW.terms.submitDecide : REVIEW.terms.submitNew}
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
				{item === null && (
					<SharePicker
						id={fieldId("share")}
						label={REVIEW.terms.share}
						value={form.share}
						onChange={(share) => change("share", share)}
						error={problems.share}
					/>
				)}

				<TextField
					id={fieldId("actionType")}
					select
					label={REVIEW.terms.kind}
					value={kind}
					onChange={(event) => {
						const next = HOLDING_ACTIONS.find((candidate) => candidate === event.target.value);
						if (next) change("actionType", next);
					}}
					error={Boolean(problems.actionType)}
					helperText={problems.actionType ?? (kind ? HOLDING_KIND[kind].hint : undefined)}
					fullWidth
					slotProps={{
						select: { renderValue: (value) => (isKind(value) ? HOLDING_KIND[value].label : "") },
					}}
				>
					{HOLDING_ACTIONS.map((option) => (
						<MenuItem key={option} value={option}>
							<Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
								<span>{HOLDING_KIND[option].label}</span>
								<Typography variant="caption" component="span">
									{HOLDING_KIND[option].hint}
								</Typography>
							</Box>
						</MenuItem>
					))}
				</TextField>

				<TextField
					id={fieldId("exDate")}
					label={REVIEW.terms.exDate}
					type="date"
					value={form.exDate}
					onChange={(event) => change("exDate", event.target.value)}
					error={Boolean(problems.exDate)}
					helperText={problems.exDate ?? REVIEW.terms.exDateHelper}
					fullWidth
				/>

				{!cancelsShares(kind) && (
					<TextField
						id={fieldId("factor")}
						label={factorLabel}
						value={form.factor}
						onChange={(event) => change("factor", event.target.value)}
						error={Boolean(problems.factor)}
						helperText={
							problems.factor ??
							(factor === null
								? REVIEW.terms.factorHelper
								: factorWords(factor, kind, counterpartSymbol))
						}
						autoComplete="off"
						slotProps={{ htmlInput: decimalKeys }}
						sx={{ maxWidth: { sm: 360 } }}
					/>
				)}

				{needsCounterpart(kind) && (
					<SharePicker
						id={fieldId("counterpart")}
						label={
							kind === "demerger"
								? REVIEW.terms.counterpartDemerger
								: REVIEW.terms.counterpartMerger
						}
						value={form.counterpart}
						onChange={(share) => change("counterpart", share)}
						error={problems.counterpart}
					/>
				)}

				{kind === "demerger" && (
					<TextField
						id={fieldId("costPercent")}
						label={REVIEW.terms.cost}
						value={form.costPercent}
						onChange={(event) => change("costPercent", event.target.value)}
						error={Boolean(problems.costPercent)}
						helperText={problems.costPercent ?? REVIEW.terms.costHelper}
						autoComplete="off"
						slotProps={{
							input: { endAdornment: <InputAdornment position="end">%</InputAdornment> },
							htmlInput: decimalKeys,
						}}
						sx={{ maxWidth: { sm: 360 } }}
					/>
				)}

				<TextField
					id={fieldId("note")}
					label={REVIEW.terms.note}
					value={form.note}
					onChange={(event) => change("note", event.target.value)}
					error={Boolean(problems.note)}
					helperText={problems.note ?? REVIEW.terms.noteHelper}
					multiline
					minRows={2}
					fullWidth
					slotProps={{ htmlInput: { maxLength: 1000 } }}
				/>

				{item && (
					<Banner tone="info">
						{REVIEW.terms.everyone(item.accountsHolding, item.share.symbol)}
					</Banner>
				)}
				{failure && <Banner tone="bad">{failure}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};

const isKind = (value: unknown): value is HoldingAction =>
	HOLDING_ACTIONS.some((kind) => kind === value);
