import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { IconAlert } from "@connected-repo/ui-mui/kosh/icons";
import { ConfirmDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Question } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { QUESTIONS } from "@frontend/copy/statements.copy";
import { type ReactNode, useState } from "react";
import { formatQuantity, timesWords } from "../../statements.utils";
import type { StatementActions } from "../../useStatementActions";
import { Num, QuestionCard, type QuestionFlow } from "../QuestionCard";

interface HoldingMismatchQuestionProps {
	question: Extract<Question, { kind: "holding_mismatch" }>;
	answerable: boolean;
	actions: StatementActions;
	flow: QuestionFlow;
	eyebrow?: ReactNode;
	note?: string;
}

/** One of the two quantities that disagree. */
const Side = ({ label, quantity }: { label: string; quantity: string }) => (
	<Box sx={{ flex: "1 1 140px", minWidth: 0, px: 1.75, py: 1.25 }}>
		<Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
			{label}
		</Typography>
		<Typography variant="h3" component="div">
			<Num>{formatQuantity(quantity)}</Num>
		</Typography>
	</Box>
);

/**
 * The broker's holdings statement says one quantity, Kosh's working another.
 * Both are shown. Splits, bonuses and mergers are Kosh's team's to decide,
 * for everyone who held the share: when one on this share is being checked,
 * the person is told so and asked nothing. Otherwise they can say they know,
 * and Kosh stops asking about this statement.
 */
export const HoldingMismatchQuestion = ({
	question,
	answerable,
	actions,
	flow,
	eyebrow,
	note,
}: HoldingMismatchQuestionProps) => {
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);

	const dismiss = async () => {
		setBusy(true);
		await actions.dismissMismatch(question);
		setBusy(false);
		setConfirming(false);
	};

	const why = question.beingChecked
		? QUESTIONS.mismatch.checking(question.symbol)
		: question.likelyFactor !== null
			? QUESTIONS.mismatch.likely(timesWords(question.likelyFactor))
			: question.instrumentId === null
				? `${QUESTIONS.mismatch.noTrades} ${QUESTIONS.mismatch.unknown}`
				: QUESTIONS.mismatch.unknown;

	return (
		<QuestionCard
			mark="≠"
			title={QUESTIONS.mismatch.title(question.symbol)}
			tag={
				question.beingChecked ? (
					<Tag tone="pending">{QUESTIONS.mismatch.checkingTag}</Tag>
				) : undefined
			}
			eyebrow={eyebrow}
			flow={flow}
			note={note}
			actions={
				answerable && !question.beingChecked ? (
					<Button variant="outlined" onClick={() => setConfirming(true)} disabled={busy}>
						{QUESTIONS.mismatch.dismiss}
					</Button>
				) : undefined
			}
		>
			<Box
				sx={(theme) => ({
					display: "flex",
					flexWrap: "wrap",
					border: `1px solid ${theme.vars.palette.kosh.line}`,
					borderRadius: "12px",
				})}
			>
				<Side
					label={QUESTIONS.mismatch.statementSays(formatDate(question.asOf))}
					quantity={question.reported}
				/>
				<Side label={QUESTIONS.mismatch.koshSays} quantity={question.expected} />
			</Box>
			<Typography variant="body2">{why}</Typography>
			<ConfirmDialog
				open={confirming}
				icon={<IconAlert />}
				title={QUESTIONS.mismatch.confirmTitle(question.symbol)}
				confirmLabel={QUESTIONS.mismatch.confirm}
				cancelLabel={QUESTIONS.mismatch.keep}
				busy={busy}
				onConfirm={() => void dismiss()}
				onCancel={() => setConfirming(false)}
			>
				{QUESTIONS.mismatch.confirmBody(
					question.symbol,
					formatQuantity(question.expected),
					formatDate(question.asOf),
				)}
			</ConfirmDialog>
		</QuestionCard>
	);
};
