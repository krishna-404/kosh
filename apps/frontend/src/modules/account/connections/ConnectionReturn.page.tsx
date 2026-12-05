import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { LinearProgress } from "@connected-repo/ui-mui/feedback/LinearProgress";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { isConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { Page } from "@frontend/components/layout/Page";
import { connectionWords } from "@frontend/copy/connections.copy";
import { ROUTES } from "@frontend/copy/nav.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { SyncProgressPanel } from "./components/SyncProgressPanel";
import { useFollowedConnection } from "./connections.queries";
import { tokenIdFrom } from "./connections.utils";

/**
 * `syncing`: this page's own sync is out. `following`: it didn't come back
 * (one was already running, or the line dropped) but a sync still runs, so
 * the page follows that one to its end.
 */
type Step =
	| { at: "working" }
	| { at: "syncing" }
	| { at: "following"; before: number | null }
	| { at: "no_token" }
	| { at: "failed"; message: string | null };

/**
 * Where the broker sends the browser after its login:
 * /accounts/:accountId/connect?tokenId=… (the Redirect URL the holder gave
 * the broker; the same for every broker — the account says which). Hands
 * the tokenId to the server, brings the account in showing each step as it
 * goes, and goes back to the account's Statements tab, which shows the result.
 */
const ConnectionReturnPage = () => {
	const { accountId = "" } = useParams();
	const { search } = useLocation();
	const navigate = useNavigate();
	const snack = useSnack();
	const client = useQueryClient();
	const finish = useMutation(orpc.connections.finishLogin.mutationOptions());
	const { status, sync, phase } = useFollowedConnection(accountId);
	const c = status.data;
	const words = connectionWords(c && isConnectableBroker(c.broker) ? c.broker : null);
	const [step, setStep] = useState<Step>({ at: "working" });
	const once = useRef(false);
	const accountPage = `${ROUTES.accounts}/${accountId}?tab=statements`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on arrival
	useEffect(() => {
		if (once.current) return;
		once.current = true;
		const tokenId = tokenIdFrom(search);
		if (!tokenId) {
			setStep({ at: "no_token" });
			return;
		}
		void (async () => {
			try {
				await finish.mutateAsync({ accountId, tokenId });
			} catch (error) {
				setStep({ at: "failed", message: errorWords(error, "") || null });
				return;
			}
			setStep({ at: "syncing" });
			let said: string;
			try {
				said = (await sync.run()).message;
			} catch (error) {
				said = errorWords(error, words.failed);
				// `run` has just re-read the status: if a sync still runs, stay with it.
				const latest = client.getQueryData(
					orpc.connections.status.queryKey({ input: { accountId } }),
				);
				if (latest?.syncing) {
					setStep({ at: "following", before: latest.lastSyncAt });
					return;
				}
			}
			// The account's card shows the result in full; this says it on the way there.
			snack(said);
			navigate(accountPage, { replace: true });
		})();
	}, []);

	// Following a sync this page didn't start: go to the account once it ends.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reacts to the sync ending only
	useEffect(() => {
		if (step.at !== "following" || !c || c.syncing) return;
		if (c.lastSync && c.lastSyncAt !== step.before) snack(c.lastSync.message);
		navigate(accountPage, { replace: true });
	}, [step.at, c?.syncing]);

	// The result is in (the server has finished) while the page is still on its way out.
	const finished =
		phase === "idle" && (step.at === "following" || (step.at === "syncing" && sync.pending));

	return (
		<Page title={words.back.title} back={accountPage}>
			<SectionCard>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
					{step.at === "failed" || step.at === "no_token" ? (
						<>
							<Banner tone="bad">
								{step.at === "no_token" ? words.back.noToken : (step.message ?? words.back.failed)}
							</Banner>
							<Box>
								<Button component={Link} to={accountPage} variant="contained">
									{words.back.toAccount}
								</Button>
							</Box>
						</>
					) : (
						<>
							<Typography role="status">
								{step.at === "working" ? words.back.working : words.back.syncing}
							</Typography>
							{step.at === "working" ? (
								<LinearProgress aria-label={words.back.working} />
							) : finished ? (
								<Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
									{c?.lastSync &&
										(c.lastSync.ok ? (
											<Typography sx={{ fontWeight: 600 }}>{c.lastSync.message}</Typography>
										) : (
											<Banner tone="bad">{c.lastSync.message}</Banner>
										))}
									<Typography variant="body2" sx={{ color: "text.secondary" }}>
										{words.back.done}
									</Typography>
								</Box>
							) : (
								<SyncProgressPanel progress={c?.progress ?? null} words={words} />
							)}
						</>
					)}
				</Box>
			</SectionCard>
		</Page>
	);
};

export default ConnectionReturnPage;
