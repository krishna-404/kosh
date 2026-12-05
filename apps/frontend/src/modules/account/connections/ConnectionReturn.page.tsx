import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { isConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import { Page } from "@frontend/components/layout/Page";
import { connectionWords } from "@frontend/copy/connections.copy";
import { ROUTES } from "@frontend/copy/nav.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useConnection, useConnectionSync } from "./connections.queries";
import { tokenIdFrom } from "./connections.utils";

type Step = { at: "working" } | { at: "syncing" } | { at: "no_token" } | { at: "failed"; message: string | null };

/**
 * Where the broker sends the browser after its login:
 * /accounts/:accountId/connect?tokenId=… (the Redirect URL the holder gave
 * the broker; the same for every broker — the account says which). Hands
 * the tokenId to the server, brings the account in, and goes back to the
 * account's Statements tab.
 */
const ConnectionReturnPage = () => {
	const { accountId = "" } = useParams();
	const { search } = useLocation();
	const navigate = useNavigate();
	const finish = useMutation(orpc.connections.finishLogin.mutationOptions());
	const sync = useConnectionSync(accountId);
	const broker = useConnection(accountId).data?.broker;
	const words = connectionWords(broker && isConnectableBroker(broker) ? broker : null);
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
			// A sync that has a problem says so on the account's card; go there either way.
			await sync.run().catch(() => undefined);
			navigate(accountPage, { replace: true });
		})();
	}, []);

	return (
		<Page title={words.back.title} back={accountPage}>
			<SectionCard>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }} aria-live="polite">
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
						<Typography>{step.at === "working" ? words.back.working : words.back.syncing}</Typography>
					)}
				</Box>
			</SectionCard>
		</Page>
	);
};

export default ConnectionReturnPage;
