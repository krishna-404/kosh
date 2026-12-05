import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { SpotIcon } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconClose, IconInstall } from "@connected-repo/ui-mui/kosh/icons";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Card } from "@connected-repo/ui-mui/layout/Card";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import { useMediaQuery, useTheme } from "@connected-repo/ui-mui/theme/useTheme";
import { usePwaInstallCtx } from "@frontend/components/notifications/PwaInstallHost";
import { isTest } from "@frontend/configs/env.config";
import { INSTALL_COPY } from "@frontend/copy/install.copy";
import { useAsksStore } from "@frontend/lib/asks/asks.store";
import { chromeIntentUrl, releaseFocus, usesInstallDialog } from "@frontend/utils/install-prompt";
import { notify } from "@frontend/utils/notify";
import { useEffect, useRef, useState } from "react";
import { InstallBlockerSheet } from "./InstallBlockerSheet";
import { onInstallDialog, openInstallDialog, prepareInstallDialog } from "./install-dialog";
import { mayAskInstallBlocker, mayOfferInstallNow, reportInstallTry } from "./install-tries";

const OFFER_DELAY_MS = 1200;
/** How soon the offer looks again when it was held back. */
const OFFER_RETRY_MS = 3000;
/** Never offered before sign-in, nor over an invitation someone just opened. */
const QUIET_PATHS = ["/auth", "/invite", "/reset"];

const isQuietPath = () => QUIET_PATHS.some((path) => window.location.pathname.startsWith(path));

/** Someone is typing, or a dialog is open: a sheet now would take the focus. */
const isBusy = () => {
	if (document.querySelector('[role="dialog"][aria-modal="true"]')) return true;
	const active = document.activeElement;
	return (
		active instanceof HTMLElement &&
		(active.isContentEditable || active.matches("input, textarea, select"))
	);
};

/** An app installed from another Android browser is asked each time it opens: "Not now" holds for this visit only. */
const MOVE_DISMISS_KEY = "pwa.move-to-chrome-dismissed";
const isMoveDismissed = (): boolean => {
	try {
		return sessionStorage.getItem(MOVE_DISMISS_KEY) === "1";
	} catch {
		return false;
	}
};
const rememberMoveDismissal = () => {
	try {
		sessionStorage.setItem(MOVE_DISMISS_KEY, "1");
	} catch {
		// The question simply comes back on the next screen.
	}
};

/**
 * The install offer (ported from MyPropInfo). It offers itself on a device
 * that can install, and opens whenever someone taps Install where the browser
 * has no dialog. Where the install dialog covers the browser (Apple's
 * walk-through, an iPhone's in-app browsers, Chromium's own dialog:
 * `usesInstallDialog`) it opens `<pwa-install>`; elsewhere (Android's move to
 * Chrome, other in-app browsers, the browser menus) this sheet shows the steps.
 *
 * Never where the app is installed here (`devices.here` pairs an iPhone's
 * Safari with its Home Screen app, which the browser cannot see); otherwise
 * it comes back 48 hours after it was last shown or closed on this device. A
 * tap on Install always shows it. On an iPhone where the steps were opened and
 * nothing was installed, the offer asks "what happened?" once instead. Every
 * showing and what came of it goes to this device's record (`install-tries`).
 */
export const PwaInstallSheet = () => {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("sm"));
	const pwa = usePwaInstallCtx();
	const [isOffered, setIsOffered] = useState(false);
	const [isPending, setIsPending] = useState(false);
	const [isBlockerOpen, setIsBlockerOpen] = useState(false);
	/** The install dialog could not load (offline, a blocked script): this sheet stands in. */
	const [isDialogDown, setIsDialogDown] = useState(false);
	const isDialogGuide = usesInstallDialog(pwa.guide) && !isDialogDown;
	/** What the dialog's answers are about, for this device's record. */
	const guideRef = useRef(pwa.guide);
	guideRef.current = pwa.guide;

	// Installed from another Android browser: asked to move to Chrome each time it opens.
	const isMove = pwa.guide === "REINSTALL_IN_CHROME";
	const isChromeHandoff = pwa.guide === "USE_CHROME" || isMove;
	const isOfferable =
		pwa.guide === "NATIVE" ||
		pwa.guide === "IOS_SAFARI" ||
		pwa.guide === "IOS_OTHER_BROWSER" ||
		pwa.guide === "MAC_SAFARI" ||
		isChromeHandoff;
	const canOffer = !isTest && isOfferable && (!pwa.isStandalone || isMove);

	useEffect(() => {
		if (!canOffer || (isMove && isMoveDismissed())) return;
		let timer = 0;
		let isLive = true;
		// Looked at when the timer fires, not when it starts: a sign-in
		// redirect moves the address after mount.
		const offer = () => {
			if (isQuietPath() || isBusy()) {
				timer = window.setTimeout(offer, OFFER_RETRY_MS);
				return;
			}
			void (async () => {
				// Opened the steps on this iPhone and nothing came of it: ask what happened, once.
				if (!isMove && (await mayAskInstallBlocker())) {
					if (!isLive) return;
					useAsksStore.getState().markShown("install");
					releaseFocus();
					setIsBlockerOpen(true);
					return;
				}
				const isAllowed = isMove || (await mayOfferInstallNow());
				if (!isLive || !isAllowed) return;
				if (!isMove) useAsksStore.getState().markShown("install");
				releaseFocus();
				if (usesInstallDialog(guideRef.current) && (await openInstallDialog())) {
					reportInstallTry("shown", { guide: guideRef.current, via: "offer" });
					return;
				}
				if (!isLive) return;
				if (usesInstallDialog(guideRef.current)) setIsDialogDown(true);
				reportInstallTry("shown", { guide: guideRef.current, via: "offer" });
				setIsOffered(true);
			})();
		};
		timer = window.setTimeout(offer, OFFER_DELAY_MS);
		return () => {
			isLive = false;
			window.clearTimeout(timer);
		};
	}, [canOffer, isMove]);

	// Made ahead, hidden, where it will be offered, so the offer opens at once.
	useEffect(() => {
		if (canOffer && isDialogGuide) void prepareInstallDialog();
	}, [canOffer, isDialogGuide]);

	// A tap on Install where the dialog covers this browser: the dialog, on its first screen like the offer.
	useEffect(() => {
		if (!pwa.isGuideOpen || !isDialogGuide) return;
		pwa.closeGuide();
		void openInstallDialog().then((isShown) => {
			if (isShown) {
				reportInstallTry("shown", { guide: guideRef.current, via: "tap" });
				return;
			}
			setIsDialogDown(true);
			void pwa.install();
		});
	}, [pwa, isDialogGuide]);

	// What the person did in the dialog, for this device's record; closing it starts the 48 hours.
	useEffect(() => onInstallDialog((step) => reportInstallTry(step, { guide: guideRef.current })), []);

	const isOpen =
		!isDialogGuide && (pwa.isGuideOpen || (isOffered && canOffer)) && pwa.guide !== "NONE";
	const steps = INSTALL_COPY.steps[pwa.guide];
	const isNative = pwa.guide === "NATIVE";

	const close = () => {
		releaseFocus();
		reportInstallTry("closed", { guide: pwa.guide });
		if (isMove) rememberMoveDismissal();
		setIsOffered(false);
		pwa.closeGuide();
	};

	const handleInstall = async () => {
		setIsPending(true);
		try {
			await pwa.install();
			releaseFocus();
			setIsOffered(false);
		} catch {
			notify(INSTALL_COPY.failed);
		} finally {
			setIsPending(false);
		}
	};

	const handleCopyLink = async () => {
		reportInstallTry("steps", { guide: pwa.guide });
		try {
			await navigator.clipboard.writeText(window.location.href);
			notify(INSTALL_COPY.linkCopied);
		} catch {
			notify(INSTALL_COPY.failed);
		}
	};

	const title = isMove ? INSTALL_COPY.moveTitle : INSTALL_COPY.title;

	const body = (
		<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }} data-testid="install-sheet">
			<Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
				<Box
					component="img"
					src="/apple-touch-icon.png"
					alt=""
					sx={{ width: 48, height: 48, borderRadius: 2.5, flexShrink: 0 }}
				/>
				<Typography variant="body2" color="text.secondary">
					{INSTALL_COPY.description}
				</Typography>
			</Box>
			{isNative ? (
				<Box component="ul" sx={{ m: 0, pl: 2.5, display: "flex", flexDirection: "column", gap: 1 }}>
					{INSTALL_COPY.features.map((feature) => (
						<Typography component="li" variant="body2" key={feature}>
							{feature}
						</Typography>
					))}
				</Box>
			) : (
				<Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
					<Typography variant="body2" color="text.secondary">
						{INSTALL_COPY.intro[pwa.guide]}
					</Typography>
					<Box
						component="ol"
						sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 1.25 }}
					>
						{steps.map((step, index) => (
							<Box
								component="li"
								key={step.id}
								sx={{ display: "flex", alignItems: "center", gap: 1.5 }}
							>
								<SpotIcon size="sm">
									<Typography component="span" variant="body2" sx={{ fontWeight: 700 }}>
										{index + 1}
									</Typography>
								</SpotIcon>
								<Typography variant="body2">
									{step.text} <strong>{step.strong}</strong> {step.after ?? ""}
								</Typography>
							</Box>
						))}
					</Box>
				</Box>
			)}
		</Box>
	);

	const actions = (
		<>
			<Button variant="text" onClick={close} disabled={isPending}>
				{INSTALL_COPY.notNow}
			</Button>
			{isNative && (
				<Button
					variant="contained"
					startIcon={<IconInstall />}
					onClick={handleInstall}
					disabled={isPending}
				>
					{INSTALL_COPY.install}
				</Button>
			)}
			{pwa.guide === "IN_APP_BROWSER" && (
				<Button variant="contained" onClick={handleCopyLink}>
					{INSTALL_COPY.copyLink}
				</Button>
			)}
			{isChromeHandoff && (
				// The same page in Chrome, through Android's intent link; Chrome is on almost every Android phone.
				<Button
					variant="contained"
					href={chromeIntentUrl()}
					onClick={() => reportInstallTry("steps", { guide: pwa.guide })}
				>
					{INSTALL_COPY.openInChrome}
				</Button>
			)}
			{!isNative && pwa.guide !== "IN_APP_BROWSER" && !isChromeHandoff && (
				<Button variant="contained" onClick={close}>
					{INSTALL_COPY.gotIt}
				</Button>
			)}
		</>
	);

	const blocker = (
		<InstallBlockerSheet
			isOpen={isBlockerOpen}
			onClose={() => setIsBlockerOpen(false)}
			onShowSteps={() => void pwa.install()}
		/>
	);

	if (phone) {
		return (
			<>
				{blocker}
				<ResponsiveDialog open={isOpen} onClose={close} title={title} actions={actions}>
					{body}
				</ResponsiveDialog>
			</>
		);
	}

	return (
		<>
			{blocker}
			{isOpen && (
				// On a computer, a card in the corner: it never blocks the page it appeared over.
				<Card
					role="dialog"
					aria-label={title}
					sx={(t) => ({
						position: "fixed",
						right: 24,
						bottom: 24,
						zIndex: t.zIndex.snackbar,
						width: 380,
						p: 2.5,
						display: "flex",
						flexDirection: "column",
						gap: 2,
						boxShadow: t.vars.palette.kosh.shadowPop,
					})}
				>
					<Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
						<Typography variant="h3" component="h2" sx={{ flex: 1, pt: 1 }}>
							{title}
						</Typography>
						<IconButton aria-label={INSTALL_COPY.notNow} onClick={close} sx={{ mr: -1, mt: -0.5 }}>
							<IconClose />
						</IconButton>
					</Box>
					{body}
					<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>{actions}</Box>
				</Card>
			)}
		</>
	);
};
