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
import type { ConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { type ConnectionWords, connectionWords } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useFollowedConnection } from "../connections.queries";
import { connectionTag, creditCount, skippedCount } from "../connections.utils";
import { ApiKeySetupDialog } from "./ApiKeySetupDialog";
import { SyncProgressPanel } from "./SyncProgressPanel";

const tags = (words: ConnectionWords) =>
	({
		syncing: { tone: "pending", icon: <IconRefresh />, label: words.tagSyncing },
		connected: { tone: "new", icon: <IconCheck />, label: words.tagConnected },
		needs_login: { tone: "pending", icon: <IconAlert />, label: words.tagNeedsLogin },
	}) as const;

/** The day Dhan's login runs out, in words: "Today 9:00 am". */
const until = (ms: number) => formatWhen(ms);

/**
 * "Connected to <broker>" on a connectable account's Statements tab, for any
 * broker: set up the API key (owners), log in when the login has run out
 * (owners), sync now (anyone who can edit), a sync in detail while it runs
 * — wherever it was started — and what the last one brought in. Its uploads
 * show in the Uploads card like any statement, and undo the same way. One
 * card per account; a login can have any number of them.
 */
export const ConnectionCard = ({ accountId, broker }: { accountId: string; broker: ConnectableBroker }) => {
	const snack = useSnack();
	const client = useQueryClient();
	const words = connectionWords(broker);
	const TAG = tags(words);
	const statusQuery = orpc.connections.status.queryOptions({ input: { accountId } });
	const { status, sync, phase } = useFollowedConnection(accountId);
	const start = useMutation(orpc.connections.startLogin.mutationOptions());
	const disconnect = useMutation(orpc.connections.disconnect.mutationOptions());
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
			snack(errorWords(error, words.failed));
		}
	};
	const syncNow = async () => {
		try {
			const result = await sync.run();
			snack(result.message);
		} catch (error) {
			snack(errorWords(error, words.failed));
		}
	};
	const forget = async () => {
		try {
			await disconnect.mutateAsync({ accountId });
			await client.invalidateQueries({ queryKey: statusQuery.queryKey });
			setConfirming(false);
			snack(words.confirmDisconnect.done);
		} catch (error) {
			snack(errorWords(error, words.failed));
		}
	};

	const tag = connectionTag(c);
	const syncing = c.syncing || sync.pending;
	// While a sync runs its progress stands where its result will; the last result is about an earlier one.
	const following = phase !== "idle";
	const skipped = following ? 0 : skippedCount(c.lastSync);
	const credits = following ? 0 : creditCount(c.lastSync);

	const setup = (
		<ApiKeySetupDialog
			broker={broker}
			open={setupOpen}
			onClose={() => setSetupOpen(false)}
			accountId={accountId}
			redirectUrl={c.redirectUrl}
			clientId={c.clientId}
		/>
	);

	if (c.state === "not_set_up")
		return (
			<SectionCard title={words.titleOff}>
				<Typography variant="body2">{words.intro}</Typography>
				<Box sx={{ mt: 1.5 }}>
					{c.canManage ? (
						<Button variant="contained" startIcon={<IconLink />} onClick={() => setSetupOpen(true)}>
							{words.setUp}
						</Button>
					) : (
						<Typography variant="body2" sx={{ color: "text.secondary" }}>
							{words.notOwner}
						</Typography>
					)}
				</Box>
				{setup}
			</SectionCard>
		);

	const lines = [
		c.clientId ? words.clientLine(c.clientId, c.apiKeyEnding) : null,
		c.state === "connected" && c.tokenExpiresAt ? words.loggedInUntil(c.loggedInAs, until(c.tokenExpiresAt)) : null,
		c.syncedThrough ? words.syncedThrough(formatDate(c.syncedThrough)) : null,
		c.lastSyncAt ? words.lastSync(formatWhen(c.lastSyncAt)) : null,
		c.state === "connected" ? words.everyEvening : null,
		c.appSavedAt && c.canManage ? words.keyAge(formatWhen(c.appSavedAt)) : null,
	].filter((line): line is string => line !== null);

	return (
		<SectionCard
			title={words.title}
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
					<Banner tone="warn">{c.canManage ? words.needsLogin : words.needsLoginNotOwner}</Banner>
				)}
				{following && <SyncProgressPanel progress={c.progress} words={words} />}
				{!following && c.lastSync && !c.lastSync.ok && <Banner tone="bad">{c.lastSync.message}</Banner>}
				{!following && c.lastSync?.ok && (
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
						{words.skipped(skipped)}
					</Typography>
				)}
				{credits > 0 && (
					<Typography variant="body2" sx={{ color: "text.secondary" }}>
						{words.credits(credits)}
					</Typography>
				)}
				{words.notFromBroker && (
					<Typography variant="body2" sx={{ color: "text.secondary" }}>
						{words.notFromBroker}
					</Typography>
				)}
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.5 }}>
					{c.state === "connected" && c.canSync && (
						<Button
							variant="contained"
							startIcon={<IconRefresh />}
							onClick={() => void syncNow()}
							disabled={syncing}
						>
							{syncing ? words.syncing : c.syncedThrough ? words.sync : words.firstSync}
						</Button>
					)}
					{c.state === "needs_login" && c.canManage && (
						<Button variant="contained" startIcon={<IconLink />} onClick={() => void logIn()} disabled={start.isPending}>
							{start.isPending ? words.loggingIn : words.logIn}
						</Button>
					)}
					{c.canManage && (
						<>
							<Button variant="text" onClick={() => setSetupOpen(true)} disabled={syncing}>
								{words.changeKey}
							</Button>
							<Button variant="text" onClick={() => setConfirming(true)} disabled={syncing}>
								{words.disconnect}
							</Button>
						</>
					)}
				</Box>
			</Box>
			{setup}
			<ConfirmDialog
				open={confirming}
				title={words.confirmDisconnect.title}
				confirmLabel={words.confirmDisconnect.confirm}
				tone="danger"
				busy={disconnect.isPending}
				onConfirm={() => void forget()}
				onCancel={() => setConfirming(false)}
			>
				{words.confirmDisconnect.body}
			</ConfirmDialog>
		</SectionCard>
	);
};
