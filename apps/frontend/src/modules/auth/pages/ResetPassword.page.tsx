import { Typography } from "@connected-repo/ui-mui/data-display/Typography";
import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { KoshWordmark } from "@connected-repo/ui-mui/kosh/KoshMark";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { Card } from "@connected-repo/ui-mui/layout/Card";
import { authClient } from "@frontend/utils/auth.client";
import { type FormEvent, useState } from "react";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router";

const MIN_PASSWORD = 8;

/** Where a "set a new password" email link lands. */
export const ResetPasswordPage = () => {
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const token = searchParams.get("token");
	const linkError = searchParams.get("error");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	const linkBroken = !token || Boolean(linkError);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!token) return;
		if (password !== confirm) {
			setProblem("The two passwords don't match.");
			return;
		}
		setBusy(true);
		setProblem(null);
		const { error } = await authClient.resetPassword({ newPassword: password, token });
		setBusy(false);
		if (error) {
			setProblem(
				error.code === "INVALID_TOKEN"
					? "This link has expired or was already used. Ask for a new one from the sign-in page."
					: "Couldn't set your password. Try again.",
			);
			return;
		}
		navigate("/auth/login?reset=done", { replace: true });
	};

	return (
		<Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 2 }}>
			<Card sx={{ width: "100%", maxWidth: 440, p: { xs: 3, md: 5 }, display: "flex", flexDirection: "column", gap: 2.5 }}>
				<KoshWordmark />
				<Typography variant="h1" component="h1">
					Set a new password
				</Typography>

				{linkBroken ? (
					<>
						<Banner tone="bad">
							This link has expired or was already used. Ask for a new one from the sign-in page.
						</Banner>
						<Button component={RouterLink} to="/auth/login" variant="contained" size="large">
							Back to sign in
						</Button>
					</>
				) : (
					<Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
						{problem && <Banner tone="bad">{problem}</Banner>}
						<TextField
							label="New password"
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							autoComplete="new-password"
							helperText={`At least ${MIN_PASSWORD} characters.`}
							slotProps={{ htmlInput: { minLength: MIN_PASSWORD } }}
							required
							fullWidth
						/>
						<TextField
							label="The same password again"
							type="password"
							value={confirm}
							onChange={(e) => setConfirm(e.target.value)}
							autoComplete="new-password"
							required
							fullWidth
						/>
						<Button type="submit" variant="contained" size="large" disabled={busy} fullWidth>
							{busy ? "Saving…" : "Save password"}
						</Button>
					</Box>
				)}
			</Card>
		</Box>
	);
};
