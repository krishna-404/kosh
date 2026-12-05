import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate, formatWhen } from "@connected-repo/ui-mui/format/date";
import { Money, Percent } from "@connected-repo/ui-mui/kosh/Money";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag, type TagTone } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type {
	ActionState,
	ReviewItem,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { kindWord, REVIEW, SOURCE_LABEL } from "@frontend/copy/corporate_actions.copy";
import type { ReactNode } from "react";
import { factorWords, itemFactor } from "../review.utils";

const STATE_TONE: Record<ActionState, TagTone> = {
	review: "pending",
	applies: "new",
	rejected: "bad",
	info: "neutral",
};

/** Whether a fraction is a whole percentage (0.35), so it reads "35%" rather than "35.00%". */
const wholePercent = (fraction: string): boolean =>
	Number.isInteger(Math.round(Number(fraction) * 1e6) / 1e4);

/** A labelled fact: "The exchange’s words", "Why it waits". */
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
	<Box sx={{ minWidth: 0 }}>
		<Typography variant="caption" component="div" sx={{ fontWeight: 600 }}>
			{label}
		</Typography>
		<Typography variant="body2" component="div" sx={{ overflowWrap: "anywhere" }}>
			{children}
		</Typography>
	</Box>
);

interface ReviewItemCardProps {
	item: ReviewItem;
	onApplies: () => void;
	onReject: () => void;
	onRecordOnly: () => void;
}

/**
 * One action on the desk: the share and the kind, the ratio in words, the
 * exchange's own words, why it waits, what confirms it, how many accounts
 * held the share and who decided it — then the three decisions. The one it
 * already stands at is left out ("Applies…" becomes "Change terms…").
 */
export const ReviewItemCard = ({
	item,
	onApplies,
	onReject,
	onRecordOnly,
}: ReviewItemCardProps) => {
	const kind = kindWord(item.actionType);
	const counterpart = item.counterpart?.symbol ?? null;
	const dates = [
		REVIEW.exDate(formatDate(item.exDate)),
		...(item.recordDate ? [REVIEW.recordDate(formatDate(item.recordDate))] : []),
	].join(" · ");
	const origin = REVIEW.origin(item.source);
	// A dividend is never applied as a change to what is held.
	const canApply = item.actionType !== "dividend";

	return (
		<SectionCard
			component="article"
			title={`${item.share.symbol} · ${kind}`}
			subtitle={[item.share.name, item.share.isin].filter(Boolean).join(" · ")}
			action={<Tag tone={STATE_TONE[item.state]}>{REVIEW.state[item.state]}</Tag>}
		>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
				<Box>
					<Typography variant="subtitle2" component="p" sx={{ m: 0 }}>
						{factorWords(itemFactor(item), item.actionType, counterpart)}
					</Typography>
					<Typography variant="body2" component="p" sx={{ m: 0 }}>
						{dates}
					</Typography>
					{item.costFraction !== null && item.actionType === "demerger" && counterpart && (
						<Typography variant="body2" component="p" sx={{ m: 0 }}>
							<Percent
								value={item.costFraction}
								decimals={wholePercent(item.costFraction) ? 0 : 2}
							/>{" "}
							{REVIEW.costMoves(counterpart)}
						</Typography>
					)}
					{item.amountPerShare !== null && (
						<Typography variant="body2" component="p" sx={{ m: 0 }}>
							<Money value={item.amountPerShare} decimals={2} /> {REVIEW.perShare}
						</Typography>
					)}
				</Box>

				<Fact label={REVIEW.exchangeSaid}>{REVIEW.quoted(item.rawText)}</Fact>
				{item.stateReason && (
					<Fact label={item.state === "review" ? REVIEW.why.review : REVIEW.why.other}>
						{item.stateReason}
					</Fact>
				)}
				<Fact label={REVIEW.confirmedBy}>
					{item.confirmations.length === 0 ? (
						REVIEW.nothingConfirms
					) : (
						<Box component="ul" sx={{ m: 0, pl: 2.5 }}>
							{item.confirmations.map((confirmation, index) => (
								// A source counts once, but the same one may be listed with different details.
								<Box component="li" key={`${confirmation.source}-${index}`}>
									<b>{SOURCE_LABEL[confirmation.source]}</b>
									{typeof confirmation.factor === "number" &&
										` · ${REVIEW.pointsTo(factorWords(confirmation.factor, item.actionType, counterpart))}`}
									{confirmation.detail && ` — ${confirmation.detail}`}
								</Box>
							))}
						</Box>
					)}
				</Fact>

				<Typography variant="body2" component="p" sx={{ m: 0 }}>
					{[REVIEW.held(item.accountsHolding), origin].filter(Boolean).join(" · ")}
				</Typography>
				{item.reviewedBy && (
					<Typography variant="body2" component="p" sx={{ m: 0, overflowWrap: "anywhere" }}>
						{REVIEW.decidedBy(
							item.reviewedBy,
							item.reviewedAt === null ? null : formatWhen(item.reviewedAt),
						)}
						{item.reviewNote && ` — ${REVIEW.decidedNote(item.reviewNote)}`}
					</Typography>
				)}

				<Box
					role="group"
					aria-label={REVIEW.actionsFor(item.share.symbol, kind)}
					sx={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 1 }}
				>
					{item.state !== "info" && (
						<Button variant="text" onClick={onRecordOnly}>
							{REVIEW.recordOnly}
						</Button>
					)}
					{item.state !== "rejected" && (
						<Button variant="outlined" onClick={onReject}>
							{REVIEW.reject}
						</Button>
					)}
					{canApply && (
						<Button
							variant={item.state === "applies" ? "outlined" : "contained"}
							onClick={onApplies}
						>
							{item.state === "applies" ? REVIEW.changeTerms : REVIEW.applies}
						</Button>
					)}
				</Box>
			</Box>
		</SectionCard>
	);
};
