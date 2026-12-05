import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Page } from "@frontend/components/layout/Page";
import { DHAN } from "@frontend/copy/connections.copy";
import { ROUTES } from "@frontend/copy/nav.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useDhanSync } from "./components/DhanCard";
import { tokenIdFrom } from "./connections.utils";

type Step = { at: "working" } | { at: "syncing" } | { at: "failed"; message: string };

/**
 * Where Dhan sends the browser after its login: /accounts/:accountId/dhan?tokenId=…
 * (the Redirect URL the holder gave Dhan). Hands the tokenId to the server,
 * brings the account in, and goes back to the account's Statements tab.
 */
const DhanReturnPage = () => {
	const { accountId = "" } = useParams();
	const { search } = useLocation();
	const navigate = useNavigate();
	const finish = useMutation(orpc.connections.dhanFinishLogin.mutationOptions());
	const sync = useDhanSync(accountId);
	const [step, setStep] = useState<Step>({ at: "working" });
	const once = useRef(false);
	const accountPage = `${ROUTES.accounts}/${accountId}?tab=statements`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on arrival
	useEffect(() => {
		if (once.current) return;
		once.current = true;
		const tokenId = tokenIdFrom(search);
		if (!tokenId) {
			setStep({ at: "failed", message: DHAN.back.noToken });
			return;
		}
		void (async () => {
			try {
				await finish.mutateAsync({ accountId, tokenId });
			} catch (error) {
				setStep({ at: "failed", message: errorWords(error, DHAN.back.failed) });
				return;
			}
			setStep({ at: "syncing" });
			// A sync that has a problem says so on the account's card; go there either way.
			await sync.run().catch(() => undefined);
			navigate(accountPage, { replace: true });
		})();
	}, []);

	return (
		<Page title={DHAN.back.title} back={accountPage}>
			<SectionCard>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }} aria-live="polite">
					{step.at === "failed" ? (
						<>
							<Banner tone="bad">{step.message}</Banner>
							<Box>
								<Button component={Link} to={accountPage} variant="contained">
									{DHAN.back.toAccount}
								</Button>
							</Box>
						</>
					) : (
						<Typography>{step.at === "working" ? DHAN.back.working : DHAN.back.syncing}</Typography>
					)}
				</Box>
			</SectionCard>
		</Page>
	);
};

export default DhanReturnPage;
