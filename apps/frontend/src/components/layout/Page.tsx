import { IconBack } from "@connected-repo/ui-mui/kosh/icons";
import { PageHeader } from "@connected-repo/ui-mui/kosh/PageHeader";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { IconButton } from "@connected-repo/ui-mui/navigation/IconButton";
import { NAV } from "@frontend/copy/nav.copy";
import { type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { useShellSlots } from "./shell.context";
import { useBack } from "./use-back";

interface PageProps {
	/** The page's name — also the browser tab title and the phone app-bar title. */
	title: string;
	/**
	 * What the desktop h1 says when it is not the page's name — the Overview
	 * greets by name ("Good evening, Anil") while its tab and app bar still
	 * say "Overview".
	 */
	heading?: string;
	/** One sentence under the title: what this page is for. */
	subtitle?: ReactNode;
	eyebrow?: ReactNode;
	/** Desktop only: a mark left of the title, and something on the title's own line. */
	leading?: ReactNode;
	titleEnd?: ReactNode;
	/** Buttons beside the title on desktop (below the subtitle on a phone). */
	actions?: ReactNode;
	/** One icon button for the phone's app bar, e.g. "add". */
	barAction?: ReactNode;
	/**
	 * Where Back goes when the page was opened afresh, for pages one level
	 * down. Otherwise Back returns to the page this one was opened from.
	 */
	back?: string;
	children?: ReactNode;
}

/**
 * Every routed screen is a <Page>. It names the screen once and puts that
 * name where each layout wants it: an h1 on desktop, the app bar on a phone,
 * and the browser tab everywhere.
 */
export const Page = ({
	title,
	heading,
	subtitle,
	eyebrow,
	leading,
	titleEnd,
	actions,
	barAction,
	back,
	children,
}: PageProps) => {
	const slots = useShellSlots();
	// Back to the page this one was opened from in Kosh, else up to its parent;
	// none on a page opened afresh with no parent. The installed app has no browser Back.
	const goBack = useBack(back);
	const backButton = goBack && (
		<IconButton aria-label={NAV.back} title={NAV.back} onClick={goBack}>
			<IconBack />
		</IconButton>
	);

	useEffect(() => {
		document.title = `${title} · Kosh`;
	}, [title]);

	return (
		<Box sx={{ display: "flex", flexDirection: "column", gap: { xs: 2, md: 2.75 } }}>
			{slots.title && createPortal(title, slots.title)}
			{slots.leading && backButton && createPortal(backButton, slots.leading)}
			{slots.action && barAction && createPortal(barAction, slots.action)}
			<PageHeader
				back={backButton}
				title={heading ?? title}
				subtitle={subtitle}
				eyebrow={eyebrow}
				leading={leading}
				titleEnd={titleEnd}
				actions={actions}
			/>
			{children}
		</Box>
	);
};
