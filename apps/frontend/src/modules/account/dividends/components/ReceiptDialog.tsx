import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Money } from "@connected-repo/ui-mui/kosh/Money";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import {
	fieldRefusal,
	gapBetween,
	isDay,
	isRefusal,
	paiseShown,
	parseAmount,
	rupees,
	scriptName,
	sharesTimesPrice,
	startingAmount,
	todayIso,
	toPaise,
} from "../dividends.utils";
import type { DividendReceipt, Outcome } from "../useDividendActions";
import { ReceiptFields, type ReceiptProblems } from "./ReceiptFields";

interface ReceiptDialogProps {
	open: boolean;
	/** The dividend being recorded. The form starts from what was recorded, else what returns count. */
	dividend: Dividend;
	onClose: () => void;
	onSave: (dividend: Dividend, receipt: DividendReceipt) => Promise<Outcome>;
}

/** What returns count for it — fixed, whatever is recorded — for reference beside what the person types. */
const Counted = ({ dividend }: { dividend: Dividend }) => {
	const sentence = sharesTimesPrice(dividend);
	return (
		<Box
			sx={(theme) => ({
				display: "flex",
				flexDirection: "column",
				gap: 0.25,
				p: 1.75,
				borderRadius: "12px",
				bgcolor: theme.vars.palette.kosh.surface2,
			})}
		>
			<Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
				{D.dialog.countedTitle}
			</Typography>
			<Typography variant="subtitle2" component="div" sx={{ fontVariantNumeric: "tabular-nums" }}>
				{sentence ? (
					D.dialog.working(sentence, rupees(dividend.amount))
				) : (
					<Money value={dividend.amount} decimals={paiseShown(dividend.amount)} />
				)}
			</Typography>
			<Typography variant="body2" component="div">
				{D.dialog.countedOn(formatDate(dividend.exDate))}
			</Typography>
			{dividend.announcement && (
				<Typography variant="body2" component="div" sx={{ overflowWrap: "anywhere" }}>
					{D.announcement(dividend.announcement)}
				</Typography>
			)}
		</Box>
	);
};

/**
 * "What reached the bank": the amount, the day and the bank's transaction
 * id, with what returns count alongside. As the amount is typed it says how
 * it compares — less is usually tax deducted at source — and that returns
 * still count the announcement. The server decides whether the day can be
 * right (not before the ex-date, not in the future); its words are shown as is.
 */
export const ReceiptDialog = ({ open, dividend, onClose, onSave }: ReceiptDialogProps) => {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("sm"));
	const formId = useId();
	const [amount, setAmount] = useState(() => startingAmount(dividend));
	const [receivedOn, setReceivedOn] = useState(dividend.receivedOn ?? "");
	const [reference, setReference] = useState(dividend.bankReference ?? "");
	const [problems, setProblems] = useState<ReceiptProblems>({});
	const [saving, setSaving] = useState(false);

	const parsed = parseAmount(amount);
	const usable = parsed !== null && toPaise(parsed) > 0 ? parsed : null;
	const gap = usable !== null && dividend.counted ? gapBetween(usable, dividend.amount) : null;
	const amountHelper: ReactNode = gap ? (
		<>
			<Money value={gap.amount} decimals={paiseShown(gap.amount)} />{" "}
			{gap.less
				? D.dialog.lessThan(rupees(dividend.amount))
				: D.dialog.moreThan(rupees(dividend.amount))}
		</>
	) : (
		D.dialog.amountHelper
	);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (saving) return;
		const amountProblem =
			parsed === null ? D.dialog.amountInvalid : usable === null ? D.dialog.amountZero : undefined;
		const dateProblem = isDay(receivedOn) ? undefined : D.dialog.dateMissing;
		if (usable === null || dateProblem)
			return setProblems({ amount: amountProblem, date: dateProblem });

		setSaving(true);
		const bankReference = reference.trim();
		const outcome = await onSave(dividend, {
			receivedAmount: usable,
			receivedOn,
			// Left empty, any reference recorded before is cleared.
			...(bankReference ? { bankReference } : {}),
		});
		setSaving(false);
		if (outcome.ok) return onClose();

		// The server's own words, beside the field they are about when that is plain.
		const words = errorWords(outcome.error, D.dialog.failed);
		const aboutAmount = fieldRefusal(outcome.error, "receivedAmount");
		const aboutReference = fieldRefusal(outcome.error, "bankReference");
		const dayIsOff = receivedOn > todayIso() || receivedOn < dividend.exDate;
		if (aboutAmount) setProblems({ amount: aboutAmount });
		else if (aboutReference) setProblems({ reference: aboutReference });
		else if (isRefusal(outcome.error) && dayIsOff) setProblems({ date: words });
		else setProblems({ other: words });
	};

	return (
		<ResponsiveDialog
			open={open}
			onClose={saving ? () => undefined : onClose}
			isDirty={
				amount !== startingAmount(dividend) ||
				receivedOn !== (dividend.receivedOn ?? "") ||
				reference !== (dividend.bankReference ?? "")
			}
			maxWidth="xs"
			title={D.dialog.title}
			subtitle={
				dividend.counted
					? D.dialog.subtitle(scriptName(dividend), formatDate(dividend.exDate))
					: D.dialog.subtitleAdded(scriptName(dividend))
			}
			actions={
				<>
					<Button variant="text" onClick={onClose} disabled={saving}>
						{D.dialog.cancel}
					</Button>
					<Button type="submit" form={formId} variant="contained" disabled={saving}>
						{D.dialog.save}
					</Button>
				</>
			}
		>
			<Box
				component="form"
				id={formId}
				noValidate
				onSubmit={(event) => void submit(event)}
				sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}
			>
				{dividend.counted ? (
					<Counted dividend={dividend} />
				) : (
					<Typography variant="body2">{D.notCounted}</Typography>
				)}
				<ReceiptFields
					amount={amount}
					onAmount={(text) => {
						setAmount(text);
						setProblems((was) => ({ ...was, amount: undefined, other: undefined }));
					}}
					amountHelper={amountHelper}
					receivedOn={receivedOn}
					onReceivedOn={(date) => {
						setReceivedOn(date);
						setProblems((was) => ({ ...was, date: undefined, other: undefined }));
					}}
					dateHelper={D.dialog.dateHelper(formatDate(dividend.exDate))}
					earliest={dividend.exDate}
					reference={reference}
					onReference={(text) => {
						setReference(text);
						setProblems((was) => ({ ...was, reference: undefined, other: undefined }));
					}}
					problems={problems}
					disabled={saving}
					focusAmount={!phone}
				/>
				{problems.other && <Banner tone="bad">{problems.other}</Banner>}
			</Box>
		</ResponsiveDialog>
	);
};
