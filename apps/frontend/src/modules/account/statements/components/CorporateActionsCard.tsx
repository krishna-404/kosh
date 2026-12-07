import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { BeforeAfter } from "@connected-repo/ui-mui/kosh/BeforeAfter";
import { RowItem } from "@connected-repo/ui-mui/kosh/RowItem";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { ACCOUNT_ACTIONS } from "@frontend/copy/corporate_actions.copy";
import { INFO } from "@frontend/copy/info.copy";
import { STATEMENTS } from "@frontend/copy/statements.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { Explain } from "@frontend/modules/money/components/Explain";
import { actionChange, actionHeading, sourcesWords } from "../corporate_actions.utils";
import { useAccountActions } from "../statements.queries";
import { countsRatio, ratioMark } from "../statements.utils";
import { PlainList } from "./PlainList";
import { QuestionMark } from "./QuestionCard";

interface CorporateActionsCardProps {
	accountId: string;
}

/**
 * The splits, bonuses and mergers that touched this account: when, what each
 * did to the quantity held (before → after), and where it was confirmed.
 * Read-only — Kosh's team decides them once, for everyone who held the share.
 * One still being checked says so, with an ⓘ, and is not counted yet.
 */
export const CorporateActionsCard = ({ accountId }: CorporateActionsCardProps) => {
	const actions = useAccountActions(accountId);

	if (actions.isPending)
		return <Skeleton variant="rounded" height={150} sx={{ borderRadius: 2.5 }} />;
	if (actions.isError)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void actions.refetch()}>
						{STATEMENTS.retry}
					</Button>
				}
			>
				{errorWords(actions.error, ACCOUNT_ACTIONS.loadFailed)}
			</Banner>
		);
	// An account no split, bonus or merger has touched has nothing to say here.
	if (actions.data.length === 0) return null;

	return (
		<SectionCard
			title={ACCOUNT_ACTIONS.title}
			subtitle={ACCOUNT_ACTIONS.subtitle}
			padding="none"
			sx={{ overflow: "hidden" }}
		>
			<PlainList>
				{actions.data.map((action) => {
					const confirmed = sourcesWords(action.sources);
					const words =
						action.announcement ??
						ACCOUNT_ACTIONS.readFromStatements(action.actionType, action.counterpart?.symbol ?? null);
					const mark = action.announcement
						? ratioMark(action.announcement)
						: countsRatio(action.quantityBefore, action.quantityAfter);
					const change = actionChange(action);
					return (
						<Box component="li" key={action.actionId}>
							<RowItem
								sx={{ pl: 2.25, pr: 2, gap: 1.5 }}
								leading={
									<QuestionMark>
										{mark ?? action.share.symbol.charAt(0)}
									</QuestionMark>
								}
								primary={`${action.share.symbol} · ${words}`}
								secondary={
									<>
										{actionHeading(action)}
										<Box component="span" sx={{ display: "block", my: 0.5 }}>
											{"held" in change ? (
												change.held
											) : (
												<BeforeAfter before={change.before} after={change.after} joiner={ACCOUNT_ACTIONS.became} />
											)}
										</Box>
										{action.state === "review" ? (
											<Box component="span" sx={{ display: "inline-flex", alignItems: "center" }}>
												<Tag tone="pending">{ACCOUNT_ACTIONS.beingChecked}</Tag>
												<Explain {...INFO.beingChecked} />
											</Box>
										) : (
											confirmed && (
												<Box component="span" sx={{ display: "block", whiteSpace: "normal" }}>
													{confirmed}
												</Box>
											)
										)}
									</>
								}
							/>
						</Box>
					);
				})}
			</PlainList>
		</SectionCard>
	);
};
