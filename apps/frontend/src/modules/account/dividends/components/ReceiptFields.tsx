import { InputAdornment } from "@connected-repo/ui-mui/form/InputAdornment";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";
import { type ReactNode, useEffect, useRef } from "react";
import { todayIso } from "../dividends.utils";

/** What is wrong with each field, in words; a field with a problem is marked. */
export interface ReceiptProblems {
	amount?: string;
	date?: string;
	reference?: string;
	/** Not about one field: shown under them all. */
	other?: string;
}

interface ReceiptFieldsProps {
	amount: string;
	onAmount: (text: string) => void;
	/** Under the amount while it has no problem: how to read it, or how it compares as typed. */
	amountHelper: ReactNode;
	receivedOn: string;
	onReceivedOn: (date: string) => void;
	dateHelper: string;
	/** The earliest day the calendar offers: the ex-date. */
	earliest: string;
	reference: string;
	onReference: (text: string) => void;
	problems: ReceiptProblems;
	disabled: boolean;
	/** Put the cursor in the amount when the dialog opens. */
	focusAmount?: boolean;
}

/** Long enough for any bank's transaction id; the server keeps up to this many characters. */
const REFERENCE_LENGTH = 60;

/**
 * The three things a person records of a dividend: what reached the bank,
 * the day it did, and the bank's transaction id (optional). The calendar
 * offers only days that can be right, but the server has the last word —
 * its refusal is shown under the field it is about.
 */
export const ReceiptFields = ({
	amount,
	onAmount,
	amountHelper,
	receivedOn,
	onReceivedOn,
	dateHelper,
	earliest,
	reference,
	onReference,
	problems,
	disabled,
	focusAmount = false,
}: ReceiptFieldsProps) => {
	const amountInput = useRef<HTMLInputElement | null>(null);
	useEffect(() => {
		if (!focusAmount) return;
		// A dialog first takes focus for itself; once it has, hand it to the field the person came for.
		const timer = window.setTimeout(() => amountInput.current?.focus(), 0);
		return () => window.clearTimeout(timer);
	}, [focusAmount]);

	return (
		<>
			<TextField
				label={D.dialog.amountLabel}
				value={amount}
				onChange={(event) => onAmount(event.target.value)}
				onFocus={(event) => event.target.select()}
				error={problems.amount !== undefined}
				helperText={problems.amount ?? amountHelper}
				disabled={disabled}
				inputRef={amountInput}
				autoComplete="off"
				fullWidth
				slotProps={{
					htmlInput: { inputMode: "decimal", maxLength: 24 },
					input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> },
					formHelperText: { role: problems.amount ? "alert" : undefined },
				}}
			/>
			<TextField
				label={D.dialog.dateLabel}
				type="date"
				value={receivedOn}
				onChange={(event) => onReceivedOn(event.target.value)}
				error={problems.date !== undefined}
				helperText={problems.date ?? dateHelper}
				disabled={disabled}
				fullWidth
				slotProps={{
					htmlInput: { min: earliest, max: todayIso() },
					formHelperText: { role: problems.date ? "alert" : undefined },
				}}
			/>
			<TextField
				label={D.dialog.referenceLabel}
				value={reference}
				onChange={(event) => onReference(event.target.value)}
				error={problems.reference !== undefined}
				helperText={problems.reference ?? D.dialog.referenceHelper}
				disabled={disabled}
				autoComplete="off"
				fullWidth
				slotProps={{
					htmlInput: {
						maxLength: REFERENCE_LENGTH,
						spellCheck: false,
						autoCapitalize: "characters",
					},
					formHelperText: { role: problems.reference ? "alert" : undefined },
				}}
			/>
		</>
	);
};
