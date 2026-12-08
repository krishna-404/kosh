import { PullToRefresh } from "@connected-repo/ui-mui/kosh/PullToRefresh";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import { PushAsk } from "@frontend/components/notifications/PushAsk";
import type { SessionInfo } from "@frontend/contexts/UserContext";
import { userContext } from "@frontend/contexts/UserContext";
import { ROUTES } from "@frontend/copy/nav.copy";
import { useRealtime } from "@frontend/hooks/use-realtime";
import { getDeviceEnv } from "@frontend/lib/device/device-env";
import { useDeviceReport } from "@frontend/lib/device/use-device-report";
import { TAB_PARAM } from "@frontend/modules/account/account.utils";
import { ViewBar } from "@frontend/modules/money/view/ViewBar";
import { bindPushAccount, syncPushIfGranted } from "@frontend/utils/push.utils";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Outlet, useLoaderData, useLocation } from "react-router";
import { AccessNotices } from "./AccessNotices";
import { entryIndex, recordPage } from "./back.trail";
import { DeskBar } from "./DeskBar";
import { OfflineBanner } from "./OfflineBanner";
import { BOTTOM_NAV_HEIGHT, BottomTabs, TopBar } from "./PhoneBars";
import { Sidebar } from "./Sidebar";
import { type ShellSlots, ShellSlotsContext } from "./shell.context";
import { TOP_INSET } from "./top-inset";

/** The pages whose figures follow the header's period, baselines and kinds. */
/** Account tabs that list records over every date: the header's period would change nothing there. */
const RECORD_TABS: ReadonlySet<string> = new Set(["cash", "entries"]);

/** Pages whose figures follow the header's view (ADR-036). */
const showsMoney = (pathname: string, search: string): boolean => {
	if (pathname === ROUTES.overview) return true;
	if (pathname.startsWith(`${ROUTES.accounts}/`))
		return !RECORD_TABS.has(new URLSearchParams(search).get(TAB_PARAM) ?? "");
	return [ROUTES.holdings, ROUTES.pnl, ROUTES.sectors, ROUTES.groups].some((p) => pathname.startsWith(p));
};

/**
 * The frame around every signed-in page.
 *
 * Desktop (md and up): a fixed sidebar and the page beside it.
 * Phone: an app bar the page fills in (title, back, one action), the page,
 * and four tabs at the bottom.
 *
 * Session data comes from `authLoader`; pages read it with `useSessionInfo()`.
 */
export const AppShell = () => {
	const theme = useTheme();
	const desktop = useMediaQuery(theme.breakpoints.up("md"));
	const sessionInfo = useLoaderData() as SessionInfo;
	const queryClient = useQueryClient();
	// The installed app has no reload button (an iPhone's has no pull either):
	// pulling down at the top fetches every figure on screen again.
	const [isInstalledApp] = useState(() => getDeviceEnv().isStandalone);

	const [leading, setLeading] = useState<HTMLElement | null>(null);
	const [deskLeading, setDeskLeading] = useState<HTMLElement | null>(null);
	const [title, setTitle] = useState<HTMLElement | null>(null);
	const [action, setAction] = useState<HTMLElement | null>(null);
	const slots = useMemo<ShellSlots>(
		() => (desktop ? { leading: deskLeading, title: null, action: null } : { leading, title, action }),
		[desktop, deskLeading, leading, title, action],
	);

	// What this device is and can do, told to the server on start, on return
	// to the front and when a permission changes (lib/device).
	const userId = sessionInfo.user?.id ?? null;
	const { pathname, search, key } = useLocation();
	// Where Back goes: each page shown, by its place in the tab's history (back.trail.ts).
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new entry on the same page has a new key, and is written down too.
	useEffect(() => {
		const at = entryIndex();
		if (at !== null) recordPage(at, pathname);
	}, [pathname, key]);
	useDeviceReport(userId);
	// What others change (an upload on a shared account, new prices, a share)
	// shows without a reload.
	useRealtime(userId);

	// Silent push registration on sign-in. NEVER prompts for permission —
	// browsers permanently disable the prompt for the origin if a person
	// dismisses a badly timed one. The ask is PushAsk and the profile.
	useEffect(() => {
		if (!userId) return;
		bindPushAccount(userId);
		void syncPushIfGranted();
	}, [userId]);

	return (
		<userContext.Provider value={sessionInfo}>
			<ShellSlotsContext.Provider value={slots}>
				<PullToRefresh
					enabled={isInstalledApp}
					onRefresh={() => queryClient.refetchQueries({ type: "active" })}
				/>
				<Box sx={{ display: "flex", minHeight: `calc(100dvh - ${TOP_INSET})` }}>
					{desktop && <Sidebar />}
					<Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
						<OfflineBanner />
						{!desktop && (
							<TopBar leadingRef={setLeading} titleRef={setTitle} actionRef={setAction} />
						)}
						<Box
							component="main"
							sx={{
								flex: 1,
								minWidth: 0,
								width: "100%",
								maxWidth: 1240,
								px: { xs: 2, md: 5 },
								pt: { xs: 2, md: 3.75 },
								pb: {
									xs: `calc(${BOTTOM_NAV_HEIGHT + 24}px + env(safe-area-inset-bottom))`,
									md: 5,
								},
							}}
						>
							<AccessNotices />
							<PushAsk />
							{desktop ? (
								<DeskBar leadingRef={setDeskLeading}>{showsMoney(pathname, search) && <ViewBar />}</DeskBar>
							) : (
								showsMoney(pathname, search) && <ViewBar />
							)}
							<Outlet context={sessionInfo} />
						</Box>
					</Box>
					{!desktop && <BottomTabs />}
				</Box>
			</ShellSlotsContext.Provider>
		</userContext.Provider>
	);
};
