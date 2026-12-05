import { Button } from "@connected-repo/ui-mui/form/Button";
import { IconLink } from "@connected-repo/ui-mui/kosh/icons";
import { useSnack } from "@connected-repo/ui-mui/kosh/SnackProvider";
import { type ConnectableBroker, isConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";
import type { DirectoryAccount } from "@connected-repo/zod-schemas/kosh/people.zod";
import { connectionWords } from "@frontend/copy/connections.copy";
import { errorWords } from "@frontend/modules/access/people.utils";
import { useEffect, useRef, useState } from "react";
import { useBrokerLogin, useConnection } from "../connections.queries";
import { canConnect } from "../connections.utils";
import { ApiKeySetupDialog } from "./ApiKeySetupDialog";

interface ConnectButtonProps {
	account: DirectoryAccount;
	variant?: "contained" | "outlined";
	/** Open the setup (or start the login) as soon as it shows — when the person came here to connect. */
	autoOpen?: boolean;
	onAutoOpened?: () => void;
}

/**
 * "Connect to Dhan" (no key yet) or "Log in to Dhan" (the login ran out),
 * wherever an account is shown to an owner. Nothing once it is logged in,
 * nothing for brokers Kosh can't connect to, nothing below owner.
 */
export const ConnectButton = ({ account, ...rest }: ConnectButtonProps) => {
	const broker = account.broker;
	if (!canConnect(account) || !isConnectableBroker(broker)) return null;
	return <ConnectAction accountId={account.id} broker={broker} {...rest} />;
};

const ConnectAction = ({
	accountId,
	broker,
	variant = "contained",
	autoOpen = false,
	onAutoOpened,
}: Omit<ConnectButtonProps, "account"> & { accountId: string; broker: ConnectableBroker }) => {
	const words = connectionWords(broker);
	const snack = useSnack();
	const status = useConnection(accountId);
	const login = useBrokerLogin(accountId);
	const [setupOpen, setSetupOpen] = useState(false);
	const opened = useRef(false);
	const state = status.data?.state;

	const act = async () => {
		if (state === "needs_login") {
			try {
				await login.run();
			} catch (error) {
				snack(errorWords(error, words.failed));
			}
		} else setSetupOpen(true);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: once, when the state is known
	useEffect(() => {
		if (!autoOpen || opened.current || !state || state === "connected") return;
		opened.current = true;
		onAutoOpened?.();
		void act();
	}, [autoOpen, state]);

	if (!status.data || state === "connected") return null;
	return (
		<>
			<Button variant={variant} startIcon={<IconLink />} onClick={() => void act()} disabled={login.pending}>
				{login.pending ? words.loggingIn : state === "needs_login" ? words.logIn : words.connectTo}
			</Button>
			<ApiKeySetupDialog
				broker={broker}
				open={setupOpen}
				onClose={() => setSetupOpen(false)}
				accountId={accountId}
				redirectUrl={status.data.redirectUrl}
				clientId={status.data.clientId}
			/>
		</>
	);
};
