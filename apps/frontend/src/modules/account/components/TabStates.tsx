import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { EmptyState } from "@connected-repo/ui-mui/kosh/EmptyState";
import { IconAdd, IconFile, IconUpload } from "@connected-repo/ui-mui/kosh/icons";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { isConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { ACCOUNT } from "@frontend/copy/account.copy";
import { ASSETS } from "@frontend/copy/assets.copy";
import { connectionWords } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { AccountInfo } from "../account.types";
import { ConnectButton } from "../connections/components/ConnectButton";
import { canConnect } from "../connections/connections.utils";
import { useTabLink } from "./useTabLink";

interface LoadFailedProps {
	error: unknown;
	/** What could not be loaded, when the server gave no words of its own. */
	fallback: string;
	onRetry: () => void;
}

/** A tab whose figures could not be loaded: what went wrong, and a way to try again. */
export const LoadFailed = ({ error, fallback, onRetry }: LoadFailedProps) => (
	<Banner
		tone="bad"
		action={
			<Button variant="outlined" onClick={onRetry}>
				{ACCOUNT.retry}
			</Button>
		}
	>
		{errorWords(error, fallback)}
	</Banner>
);

interface NothingYetProps {
	info: AccountInfo;
	/** Defaults to "No statements yet" and its two sentences. */
	title?: string;
	canEditBody?: (broker: string) => string;
	viewerBody?: string;
}

/**
 * A tab with nothing to show because no statement is in. Someone who can
 * upload gets the button; someone who can only view is told who has not
 * uploaded yet — never a button they cannot use. At a broker Kosh can
 * connect to, connecting comes first (owners) or is mentioned (editors).
 */
export const NothingYet = ({
	info,
	title = ACCOUNT.nothingYet.title,
	canEditBody = ACCOUNT.nothingYet.canEdit,
	viewerBody = ACCOUNT.nothingYet.viewer,
}: NothingYetProps) => {
	const { linkTo } = useTabLink();
	const { account } = info;
	// Something entered by hand has no statements: its figures start with its first entry.
	if (account.assetKind)
		return (
			<SectionCard>
				<EmptyState
					icon={<IconFile />}
					title={ASSETS.empty.title}
					actions={
						info.canEdit ? (
							<Button
								variant="contained"
								startIcon={<IconAdd />}
								component={Link}
								to={linkTo("entries", { add: "1" })}
							>
								{ASSETS.add}
							</Button>
						) : undefined
					}
				>
					{info.canEdit ? ASSETS.empty.body : ASSETS.readOnly}
				</EmptyState>
			</SectionCard>
		);
	const connect = canConnect(account);
	const words = isConnectableBroker(account.broker) ? connectionWords(account.broker) : null;
	const body = !info.canEdit
		? viewerBody
		: connect
			? (words?.emptyOwner ?? canEditBody(info.broker))
			: words && account.connection !== "connected" && account.myLevel !== "owner"
				? words.emptyEditor
				: canEditBody(info.broker);
	return (
		<SectionCard>
			<EmptyState
				icon={<IconFile />}
				title={title}
				actions={
					info.canEdit ? (
						<>
							<ConnectButton account={account} />
							<Button
								variant={connect ? "outlined" : "contained"}
								startIcon={<IconUpload />}
								component={Link}
								to={linkTo("statements", { upload: "1" })}
							>
								{ACCOUNT.uploadStatement}
							</Button>
						</>
					) : undefined
				}
			>
				{body}
			</EmptyState>
		</SectionCard>
	);
};

interface RefreshingProps {
	/** The figures on screen are the earlier ones while new ones load. */
	on: boolean;
	children: ReactNode;
}

/** Figures that are being replaced are dimmed, so old numbers are not read as new. */
export const Refreshing = ({ on, children }: RefreshingProps) => (
	<Box
		aria-busy={on || undefined}
		sx={(theme) => ({
			display: "flex",
			flexDirection: "column",
			gap: { xs: 2, md: 2.25 },
			minWidth: 0,
			opacity: on ? 0.55 : 1,
			transition: theme.transitions.create("opacity", { duration: 200 }),
		})}
	>
		{children}
	</Box>
);
