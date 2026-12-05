import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Alert } from "@connected-repo/ui-mui/feedback/Alert";
import { Skeleton } from "@connected-repo/ui-mui/feedback/Skeleton";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { ToggleButton } from "@connected-repo/ui-mui/form/ToggleButton";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import {
	isChannelOn,
	isLocked,
	NOTIFICATION_CHANNELS,
	withChannel,
} from "@connected-repo/zod-schemas/notifications/notifications";
import { Page } from "@frontend/components/layout/Page";
import { ROUTES } from "@frontend/copy/nav.copy";
import { NOTIFICATIONS_COPY } from "@frontend/copy/notifications.copy";
import { NOTIFICATION_GROUPS } from "@frontend/lib/notifications/groups";
import { useNotificationPreferences } from "@frontend/lib/notifications/use-notification-preferences";
import { useCanReview } from "@frontend/modules/superadmin/review.queries";

/**
 * Every kind of message Kosh sends, each with its three ways (ported from
 * MyPropInfo): the bell in the app, a push on devices where notifications are
 * on, and email. The defaults are quiet; a change saves at once.
 */
export default function NotificationPreferencesPage() {
	const { query, preferences, save, isSaving } = useNotificationPreferences();
	const onTeam = useCanReview().data?.canReview === true;

	return (
		<Page title={NOTIFICATIONS_COPY.pageTitle} subtitle={NOTIFICATIONS_COPY.pageSubtitle} back={ROUTES.profile}>
			{query.isPending ? (
				<Skeleton variant="rounded" height={240} />
			) : !preferences ? (
				<Alert
					severity="error"
					action={
						<Button color="inherit" size="small" onClick={() => void query.refetch()}>
							{NOTIFICATIONS_COPY.retry}
						</Button>
					}
				>
					{NOTIFICATIONS_COPY.loadFailed}
				</Alert>
			) : (
				NOTIFICATION_GROUPS.filter((group) => !group.team || onTeam).map((group) => (
					<SectionCard key={group.title} title={group.title}>
						{group.kinds.map((kind) => {
							const words = NOTIFICATIONS_COPY.kinds[kind];
							return (
								<Box
									key={kind}
									data-testid={`notification-${kind}`}
									sx={{
										display: "flex",
										flexWrap: "wrap",
										alignItems: "center",
										justifyContent: "space-between",
										gap: 1.5,
										py: 1.25,
										"&:not(:last-of-type)": { borderBottom: 1, borderColor: "divider" },
									}}
								>
									<Box sx={{ minWidth: 0, flex: "1 1 200px" }}>
										<Typography variant="body1" sx={{ fontWeight: 600 }}>
											{words.title}
										</Typography>
										<Typography variant="caption" color="text.secondary" component="div">
											{words.body}
										</Typography>
									</Box>
									<Box role="group" aria-label={words.title} sx={{ display: "flex", gap: 0.75 }}>
										{NOTIFICATION_CHANNELS.map((channel) => {
											const isOn = isChannelOn(preferences, kind, channel);
											const locked = isLocked(kind, channel);
											return (
												<ToggleButton
													key={channel}
													value={channel}
													size="small"
													selected={isOn}
													disabled={locked || isSaving}
													title={locked ? NOTIFICATIONS_COPY.alwaysOn : undefined}
													aria-label={`${NOTIFICATIONS_COPY.channels[channel]}: ${words.title}`}
													onChange={() => save(withChannel(preferences, kind, channel, !isOn))}
													sx={{ borderRadius: 999, px: 1.5, py: 0.25, textTransform: "none" }}
												>
													{NOTIFICATIONS_COPY.channels[channel]}
												</ToggleButton>
											);
										})}
									</Box>
								</Box>
							);
						})}
					</SectionCard>
				))
			)}
		</Page>
	);
}
