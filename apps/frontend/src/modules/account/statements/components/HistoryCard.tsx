import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconAlert, IconCheck } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import type { History } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { HISTORY } from "@frontend/copy/history.copy";
import { STATEMENTS } from "@frontend/copy/statements.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { needsFiles } from "../plan.utils";
import { useHistory } from "../statements.queries";
import { historyIsEmpty, ledgerMoney } from "../statements.utils";
import { NextDownloads } from "./NextDownloads";
import { YearGrid } from "./YearGrid";

/** What the ledger starts from and what the holdings statement checks, one line each. */
const Footnotes = ({ history }: { history: History }) => {
	const { ledger, holdings } = history;
	const lines = [
		ledger && Number(ledger.openingBalance) === 0 ? HISTORY.startsFromZero : null,
		ledger && Number(ledger.openingBalance) !== 0 && ledger.openingExplained
			? HISTORY.openingExplained(ledgerMoney(ledger.openingBalance), formatDate(ledger.from))
			: null,
		holdings ? HISTORY.holdings(formatDate(holdings.asOf)) : null,
	].filter((line): line is string => line !== null);
	if (lines.length === 0) return null;
	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
			{lines.map((line) => (
				<Typography key={line} variant="caption" component="p" sx={{ m: 0 }}>
					{line}
				</Typography>
			))}
		</Box>
	);
};

interface HistoryCardProps {
	accountId: string;
	/** The account's broker, to name its files and where its site keeps them. */
	broker: Broker | null;
}

/**
 * "What Kosh still needs" while anything is: exactly which files to
 * download next, then what is in, year by year. Once nothing is missing,
 * "How complete the history is", with the same years. True returns need
 * every rupee since the account's first day, up to today.
 */
export const HistoryCard = ({ accountId, broker }: HistoryCardProps) => {
	const history = useHistory(accountId);

	if (history.isPending) return <Skeleton variant="rounded" height={190} sx={{ borderRadius: 2.5 }} />;
	if (history.isError)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void history.refetch()}>
						{STATEMENTS.retry}
					</Button>
				}
			>
				{errorWords(history.error, HISTORY.loadFailed)}
			</Banner>
		);

	const { plan, complete } = history.data;
	const empty = historyIsEmpty(history.data);
	const needs = needsFiles(plan);
	return (
		<SectionCard
			title={needs ? HISTORY.needsTitle : HISTORY.title}
			subtitle={empty ? HISTORY.nothingYet : complete ? HISTORY.completeBody : HISTORY.needsBody}
			action={
				empty ? undefined : complete ? (
					<Tag tone="new" icon={<IconCheck />}>
						{HISTORY.complete}
					</Tag>
				) : (
					<Tag tone="pending" icon={<IconAlert />}>
						{HISTORY.incomplete}
					</Tag>
				)
			}
		>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 2.25 }}>
				<NextDownloads steps={plan.next} broker={broker} withOptional />
				{plan.years.length > 0 && (
					<Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
						<Typography variant="subtitle2" component="h3">
							{HISTORY.gridTitle}
						</Typography>
						<YearGrid plan={plan} />
					</Box>
				)}
				<Footnotes history={history.data} />
			</Box>
		</SectionCard>
	);
};
