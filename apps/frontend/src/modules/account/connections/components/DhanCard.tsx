import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { formatDate, formatWhen } from "@connected-repo/ui-mui/format/date";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { IconAlert, IconCheck, IconLink, IconRefresh } from "@connected-repo/ui-mui/kosh/icons";
import { ConfirmDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Tag } from "@connected-repo/ui-mui/kosh/Tag";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import type { SyncResult } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { DHAN } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useRefreshMoney } from "@frontend/modules/money/money.queries";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { creditCount, dhanTag, skippedCount, syncAdded } from "../connections.utils";
import { DhanSetupDialog } from "./DhanSetupDialog";

const TAG = {
	syncing: { tone: "pending", icon: <IconRefresh />, label: DHAN.tagSyncing },
	connected: { tone: "new", icon: <IconCheck />, label: DHAN.tagConnected },
	needs_login: { tone: "pending", icon: <IconAlert />, label: DHAN.tagNeedsLogin },
} as const;

/** The day Dhan's login runs out, in words: "Today 9:00 am". */
const until = (ms: number) => formatWhen(ms);

/** Run a sync and say what it did. Shared by the card and the page Dhan returns to. */
export const useDhanSync = (accountId: string) => {
	const client = useQueryClient();
	const refresh = useRefreshMoney();
	const sync = useMutation(orpc.connections.dhanSync.mutationOptions());
	const status = orpc.connections.dhanStatus.queryOptions({ input: { accountId } });
	return {
		pending: sync.isPending,
		run: async (): Promise<SyncResult> => {
			try {
				const result = await sync.mutateAsync({ accountId });
				if (syncAdded(result) > 0) await refresh();
				return result;
			} finally {
				await client.invalidateQueries({ queryKey: status.queryKey });
			}
		},
	};
};

/**
 * "Connected to Dhan" on a Dhan account's Statements tab: set up the API key
 * (owners), log in to Dhan when the day's login has run out (owners), sync
 * now (anyone who can edit), and what the last sync brought in. Its uploads
 * show in the Uploads card like any statement, and undo the same way.
 */
export const DhanCard = ({ accountId }: { accountId: string }) => {
	const snack = useSnack();
	const client = useQueryClient();
	const statusQuery = orpc.connections.dhanStatus.queryOptions({ input: { accountId } });
	const status = useQuery(statusQuery);
	const sync = useDhanSync(accountId);
	const start = useMutation(orpc.connections.dhanStartLogin.mutationOptions());
	const disconnect = useMutation(orpc.connections.dhanDisconnect.mutationOptions());
	const [setupOpen, setSetupOpen] = useState(false);
	const [confirming, setConfirming] = useState(false);

	if (status.isPending) return <Skeleton variant="rounded" height={150} sx={{ borderRadius: 2.5 }} />;
	if (status.isError || !status.data.available) return null;
	const c = status.data;

	const logIn = async () => {
		try {
			const { loginUrl } = await start.mutateAsync({ accountId });
			window.location.assign(loginUrl);
		} catch (error) {
			snack(errorWords(error, DHAN.failed));
		}
	};
	const syncNow = async () => {
		try {
			const result = await sync.run();
			snack(result.message);
		} catch (error) {
			snack(errorWords(error, DHAN.failed));
		}
	};
	const forget = async () => {
		try {
			await disconnect.mutateAsync({ accountId });
			await client.invalidateQueries({ queryKey: statusQuery.queryKey });
			setConfirming(false);
			snack(DHAN.confirmDisconnect.done);
		} catch (error) {
			snack(errorWords(error, DHAN.failed));
		}
	};

	const tag = dhanTag(c);
	const syncing = c.syncing || sync.pending;
	const skipped = skippedCount(c.lastSync);
	const credits = creditCount(c.lastSync);

	const setup = (
		<DhanSetupDialog
			open={setupOpen}
			onClose={() => setSetupOpen(false)}
			accountId={accountId}
			redirectUrl={c.redirectUrl}
			clientId={c.clientId}
		/>
	);

	if (c.state === "not_set_up")
		return (
			<SectionCard title={DHAN.titleOff}>
				<Typography variant="body2">{DHAN.intro}</Typography>
				<Box sx={{ mt: 1.5 }}>
					{c.canManage ? (
						<Button variant="contained" startIcon={<IconLink />} onClick={() => setSetupOpen(true)}>
							{DHAN.setUp}
						</Button>
					) : (
						<Typography variant="body2" sx={{ color: "text.secondary" }}>
							{DHAN.notOwner}
						</Typography>
					)}
				</Box>
				{setup}
			</SectionCard>
		);

	const lines = [
		c.clientId ? DHAN.clientLine(c.clientId, c.apiKeyEnding) : null,
		c.state === "connected" && c.tokenExpiresAt ? DHAN.loggedInUntil(c.loggedInAs, until(c.tokenExpiresAt)) : null,
		c.syncedThrough ? DHAN.syncedThrough(formatDate(c.syncedThrough)) : null,
		c.lastSyncAt ? DHAN.lastSync(formatWhen(c.lastSyncAt)) : null,
		c.state === "connected" ? DHAN.everyEvening : null,
		c.appSavedAt && c.canManage ? DHAN.keyAge(formatWhen(c.appSavedAt)) : null,
	].filter((line): line is string => line !== null);

	return (
		<SectionCard
			title={DHAN.title}
			action={
				tag && (
					<Tag tone={TAG[syncing ? "syncing" : tag].tone} icon={TAG[syncing ? "syncing" : tag].icon}>
						{TAG[syncing ? "syncing" : tag].label}
					</Tag>
				)
			}
		>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
				{c.state === "needs_login" && (
					<Banner tone="warn">{c.canManage ? DHAN.needsLogin : DHAN.needsLoginNotOwner}</Banner>
				)}
				{c.lastSync && !c.lastSync.ok && <Banner tone="bad">{c.lastSync.message}</Banner>}
				{c.lastSync?.ok && (
					<Typography variant="body2" sx={{ fontWeight: 600 }}>
						{c.lastSync.message}
					</Typography>
				)}
				{lines.map((line) => (
					<Typography variant="body2" key={line} sx={{ color: "text.secondary" }}>
						{line}
					</Typography>
				))}
				{skipped > 0 && (
					<Typography variant="body2" sx={{ color: "text.secondary" }}>
						{DHAN.skipped(skipped)}
					</Typography>
				)}
				{credits > 0 && (
					<Typography variant="body2" sx={{ color: "text.secondary" }}>
						{DHAN.credits(credits)}
					</Typography>
				)}
				<Typography variant="body2" sx={{ color: "text.secondary" }}>
					{DHAN.notFromDhan}
				</Typography>
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.5 }}>
					{c.state === "connected" && c.canSync && (
						<Button
							variant="contained"
							startIcon={<IconRefresh />}
							onClick={() => void syncNow()}
							disabled={syncing}
						>
							{syncing ? DHAN.syncing : c.syncedThrough ? DHAN.sync : DHAN.firstSync}
						</Button>
					)}
					{c.state === "needs_login" && c.canManage && (
						<Button variant="contained" startIcon={<IconLink />} onClick={() => void logIn()} disabled={start.isPending}>
							{start.isPending ? DHAN.loggingIn : DHAN.logIn}
						</Button>
					)}
					{c.canManage && (
						<>
							<Button variant="text" onClick={() => setSetupOpen(true)} disabled={syncing}>
								{DHAN.changeKey}
							</Button>
							<Button variant="text" onClick={() => setConfirming(true)} disabled={syncing}>
								{DHAN.disconnect}
							</Button>
						</>
					)}
				</Box>
			</Box>
			{setup}
			<ConfirmDialog
				open={confirming}
				title={DHAN.confirmDisconnect.title}
				confirmLabel={DHAN.confirmDisconnect.confirm}
				tone="danger"
				busy={disconnect.isPending}
				onConfirm={() => void forget()}
				onCancel={() => setConfirming(false)}
			>
				{DHAN.confirmDisconnect.body}
			</ConfirmDialog>
		</SectionCard>
	);
};
