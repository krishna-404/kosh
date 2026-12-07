import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney } from "@connected-repo/ui-mui/format/money";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconAdd, IconDelete } from "@connected-repo/ui-mui/kosh/icons";
import { RowItem } from "@connected-repo/ui-mui/kosh/RowItem";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import type { AssetEntry } from "@connected-repo/zod-schemas/kosh/assets.zod";
import { ASSETS } from "@frontend/copy/assets.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import type { AccountInfo } from "../account.types";
import { NothingYet } from "../components/TabStates";
import { AddEntryDialog } from "./AddEntryDialog";

const rupees = (amount: string): string =>
	formatMoney(amount, { decimals: Number.isInteger(Number(amount)) ? 0 : 2 });

/**
 * What has been entered for something no broker reports, newest first: money
 * put in and taken out, interest or rent paid, and its value now and then.
 * Everyone who can see it reads the list; whoever can edit it adds an entry
 * (`?add=1` opens the form) or removes one, with Undo.
 */
export const EntriesTab = ({ info }: { info: AccountInfo }) => {
	const { account, canEdit } = info;
	const snack = useSnack();
	const refresh = useRefreshMoney();
	const entries = useQuery(orpc.assets.entries.queryOptions({ input: { accountId: account.id } }));
	const remove = useMutation(orpc.assets.remove.mutationOptions());
	const add = useMutation(orpc.assets.add.mutationOptions());
	const [params, setParams] = useSearchParams();
	const adding = canEdit && params.get("add") === "1";
	const setAdding = (open: boolean) =>
		setParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (open) next.set("add", "1");
				else next.delete("add");
				return next;
			},
			{ replace: !open },
		);

	const putBack = async (entry: AssetEntry) => {
		try {
			await add.mutateAsync({
				accountId: account.id,
				kind: entry.kind,
				date: entry.date,
				amount: Number(entry.amount),
				...(entry.note ? { note: entry.note } : {}),
			});
			await refresh();
		} catch (error) {
			snack(errorWords(error, ASSETS.failed));
		}
	};
	const removeEntry = async (entry: AssetEntry) => {
		try {
			await remove.mutateAsync({ entryId: entry.id });
			await refresh();
			snack({ message: ASSETS.removed, actionLabel: ASSETS.undo, onAction: () => void putBack(entry) });
		} catch (error) {
			snack(errorWords(error, ASSETS.failed));
		}
	};

	const dialog = (
		<AddEntryDialog
			open={adding}
			onClose={() => setAdding(false)}
			account={{ id: account.id, label: account.label }}
		/>
	);

	if (entries.isPending)
		return <Skeleton variant="rounded" height={220} sx={{ borderRadius: 2.5 }} />;
	if (entries.isError)
		return (
			<Banner
				tone="bad"
				action={
					<Button variant="outlined" onClick={() => void entries.refetch()}>
						{ASSETS.retry}
					</Button>
				}
			>
				{errorWords(entries.error, ASSETS.loadFailed)}
			</Banner>
		);
	if (entries.data.entries.length === 0)
		return (
			<>
				<NothingYet info={info} />
				{dialog}
			</>
		);

	return (
		<SectionCard
			padding="none"
			title={ASSETS.title}
			subtitle={canEdit ? ASSETS.subtitle : ASSETS.readOnly}
			action={
				canEdit ? (
					<Button variant="outlined" startIcon={<IconAdd />} onClick={() => setAdding(true)}>
						{ASSETS.add}
					</Button>
				) : undefined
			}
		>
			<Box component="ul" aria-label={ASSETS.title} sx={{ m: 0, p: 0, listStyle: "none" }}>
				{entries.data.entries.map((entry) => {
					const what = `${ASSETS.rowKinds[entry.kind]} ${rupees(entry.amount)}`;
					return (
						<Box component="li" key={entry.id}>
							<RowItem
								primary={what}
								secondary={[
									formatDate(entry.date),
									entry.note,
									entry.byName ? ASSETS.by(entry.byName) : null,
								]
									.filter(Boolean)
									.join(" · ")}
								trailing={
									canEdit ? (
										<IconButton
											aria-label={`${ASSETS.remove}: ${what}, ${formatDate(entry.date)}`}
											onClick={() => void removeEntry(entry)}
											disabled={remove.isPending}
										>
											<IconDelete />
										</IconButton>
									) : undefined
								}
							/>
						</Box>
					);
				})}
			</Box>
			{entries.data.valuedOn === null && (
				<Typography variant="body2" sx={{ px: 2.5, py: 1.5 }}>
					{ASSETS.notValued}
				</Typography>
			)}
			{dialog}
		</SectionCard>
	);
};
