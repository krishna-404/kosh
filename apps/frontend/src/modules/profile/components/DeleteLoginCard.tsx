import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { ResponsiveDialog } from "@connected-repo/ui-mui/kosh/ResponsiveDialog";
import { SectionCard } from "@connected-repo/ui-mui/kosh/SectionCard";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { DELETION } from "@frontend/copy/deletion.copy";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { leaveSignedOut } from "@frontend/utils/signout.utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

const isEmailMismatch = (error: unknown): boolean =>
	typeof error === "object" &&
	error !== null &&
	"data" in error &&
	typeof error.data === "object" &&
	error.data !== null &&
	"code" in error.data &&
	error.data.code === "EMAIL_MISMATCH";

/**
 * Deleting one's login: what goes with it (accounts only this person owns),
 * an address typed out to confirm, then signed out everywhere for the grace
 * period. Signing in again before it ends keeps everything.
 */
export const DeleteLoginCard = ({ email }: { email: string }) => {
	const [isOpen, setIsOpen] = useState(false);
	const [typed, setTyped] = useState("");
	const state = useQuery({ ...orpc.me.deletion.queryOptions(), enabled: isOpen });
	const request = useMutation(orpc.me.deleteAccount.mutationOptions({ onSuccess: () => leaveSignedOut() }));
	const matches = typed.trim().toLowerCase() === email.toLowerCase();
	const close = () => {
		setIsOpen(false);
		setTyped("");
		request.reset();
	};

	return (
		<SectionCard title={DELETION.title}>
			<Box sx={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
				<Typography variant="body2" sx={{ color: "text.secondary" }}>
					{DELETION.lead}
				</Typography>
				<Button color="error" variant="outlined" onClick={() => setIsOpen(true)}>
					{DELETION.open}
				</Button>
			</Box>
			<ResponsiveDialog
				open={isOpen}
				onClose={close}
				maxWidth="sm"
				isDirty={typed !== ""}
				title={DELETION.dialogTitle}
				subtitle={DELETION.lead}
				actions={
					<>
						<Button variant="text" onClick={close} disabled={request.isPending}>
							{DELETION.cancel}
						</Button>
						<Button
							variant="contained"
							color="error"
							disabled={!matches || request.isPending || !state.data}
							onClick={() => request.mutate({ confirmEmail: typed })}
						>
							{DELETION.confirm}
						</Button>
					</>
				}
			>
				<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
					{state.isError && <Banner tone="bad">{DELETION.loadFailed}</Banner>}
					{state.data &&
						(state.data.soleAccounts.length === 0 ? (
							<Typography>{DELETION.nothingGoes}</Typography>
						) : (
							<>
								<Typography>{DELETION.willGo}</Typography>
								<Box component="ul" sx={{ m: 0, pl: 3, display: "flex", flexDirection: "column", gap: 1 }}>
									{state.data.soleAccounts.map((account) => (
										<li key={account.id}>
											<Typography component="span" sx={{ fontWeight: 600 }}>
												{account.holderName} · {account.label}
											</Typography>
											{account.others > 0 && (
												<Typography variant="body2" sx={{ color: "text.secondary" }}>
													{DELETION.othersLose(account.others)}
												</Typography>
											)}
										</li>
									))}
								</Box>
								<Typography variant="body2" sx={{ color: "text.secondary" }}>
									{DELETION.sharedStay}
								</Typography>
							</>
						))}
					<TextField
						label={DELETION.confirmLabel}
						placeholder={email}
						value={typed}
						onChange={(event) => setTyped(event.target.value)}
						autoComplete="off"
						type="email"
						fullWidth
					/>
					{request.isError && (
						<Banner tone="bad">{isEmailMismatch(request.error) ? DELETION.mismatch : DELETION.failed}</Banner>
					)}
				</Box>
			</ResponsiveDialog>
		</SectionCard>
	);
};
