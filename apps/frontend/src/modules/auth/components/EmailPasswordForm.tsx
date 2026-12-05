import { Button } from "@connected-repo/ui-mui/form/Button";
import { TextField } from "@connected-repo/ui-mui/form/TextField";
import { Banner } from "@connected-repo/ui-mui/kosh/Banner";
import { Box } from "@connected-repo/ui-mui/layout/Box";
import { HOME } from "@frontend/copy/nav.copy";
import { authClient } from "@frontend/utils/auth.client";
import { type FormEvent, useState } from "react";

type Mode = "signIn" | "signUp" | "forgot";

type Notice = { tone: "good" | "bad" | "info"; text: string; resendTo?: string };

const MIN_PASSWORD = 8;

const browserTimezone = (): string => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || "Etc/UTC";
	} catch {
		return "Etc/UTC";
	}
};

/** Better Auth error codes, in plain words. */
const errorText = (code: string | undefined, fallback: string): string => {
	switch (code) {
		case "INVALID_EMAIL_OR_PASSWORD":
			return "That email and password don't match. Try again, or set a new password.";
		case "USER_ALREADY_EXISTS":
		case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
			return "There's already a Kosh login for this email. Sign in instead — or set a new password if you signed up with Google.";
		case "PASSWORD_TOO_SHORT":
			return `Use at least ${MIN_PASSWORD} characters.`;
		case "PASSWORD_TOO_LONG":
			return "That password is too long.";
		case "INVALID_EMAIL":
			return "That doesn't look like an email address.";
		default:
			return fallback;
	}
};

/** Sign in, create a login, or ask for a new password — with an email address. */
export const EmailPasswordForm = ({ appOrigin }: { appOrigin: string }) => {
	const [mode, setMode] = useState<Mode>("signIn");
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState<Notice | null>(null);

	const verifiedURL = `${appOrigin}/auth/verified`;

	const switchTo = (next: Mode) => {
		setMode(next);
		setNotice(null);
	};

	const resend = async (to: string) => {
		setBusy(true);
		await authClient.sendVerificationEmail({ email: to, callbackURL: verifiedURL });
		setBusy(false);
		setNotice({ tone: "info", text: `We've sent a new link to ${to}. It works for one hour.` });
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setBusy(true);
		setNotice(null);
		const address = email.trim();

		if (mode === "forgot") {
			await authClient.requestPasswordReset({
				email: address,
				redirectTo: `${appOrigin}/auth/reset-password`,
			});
			setBusy(false);
			// The same words whether or not the address has a login.
			setNotice({
				tone: "info",
				text: `If ${address} has a Kosh login, a link to set a new password is on its way. It works for one hour.`,
			});
			return;
		}

		if (mode === "signUp") {
			const { data, error } = await authClient.signUp.email({
				name: name.trim(),
				email: address,
				password,
				timezone: browserTimezone(),
				themeSetting: "system",
				callbackURL: verifiedURL,
			});
			setBusy(false);
			if (error) {
				setNotice({ tone: "bad", text: errorText(error.code, "Couldn't create your login. Try again.") });
				return;
			}
			if (data?.token) {
				window.location.href = `${appOrigin}${HOME}`;
				return;
			}
			setPassword("");
			setMode("signIn");
			setNotice({
				tone: "good",
				text: `Check ${address} for a link to confirm it. Then sign in here.`,
				resendTo: address,
			});
			return;
		}

		const { error } = await authClient.signIn.email({
			email: address,
			password,
			rememberMe: true,
			callbackURL: `${appOrigin}${HOME}`,
		});
		if (error) {
			setBusy(false);
			if (error.status === 403 || error.code === "EMAIL_NOT_VERIFIED") {
				setNotice({
					tone: "info",
					text: `Confirm ${address} first — we've emailed you a link.`,
					resendTo: address,
				});
				return;
			}
			setNotice({ tone: "bad", text: errorText(error.code, "Sign-in didn't work. Try again.") });
			return;
		}
		// Password sign-in sets the session cookie and returns no redirect.
		window.location.href = `${appOrigin}${HOME}`;
	};

	const submitLabel = {
		signIn: busy ? "Signing in…" : "Sign in",
		signUp: busy ? "Creating your login…" : "Create login",
		forgot: busy ? "Sending…" : "Email me a link",
	}[mode];

	return (
		<Box
			component="form"
			onSubmit={submit}
			aria-label={mode === "signUp" ? "Create a login" : mode === "forgot" ? "Set a new password" : "Sign in with email"}
			sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}
		>
			{notice && (
				<Banner
					tone={notice.tone}
					action={
						notice.resendTo ? (
							<Button
								size="small"
								color="inherit"
								disabled={busy}
								onClick={() => notice.resendTo && resend(notice.resendTo)}
							>
								Send again
							</Button>
						) : undefined
					}
				>
					{notice.text}
				</Banner>
			)}

			{mode === "signUp" && (
				<TextField
					label="Your name"
					value={name}
					onChange={(e) => setName(e.target.value)}
					autoComplete="name"
					required
					fullWidth
				/>
			)}
			<TextField
				label="Email"
				type="email"
				value={email}
				onChange={(e) => setEmail(e.target.value)}
				autoComplete="email"
				required
				fullWidth
			/>
			{mode !== "forgot" && (
				<TextField
					label="Password"
					type="password"
					value={password}
					onChange={(e) => setPassword(e.target.value)}
					autoComplete={mode === "signUp" ? "new-password" : "current-password"}
					helperText={mode === "signUp" ? `At least ${MIN_PASSWORD} characters.` : undefined}
					slotProps={{ htmlInput: { minLength: mode === "signUp" ? MIN_PASSWORD : undefined } }}
					required
					fullWidth
				/>
			)}

			<Button type="submit" variant="contained" size="large" fullWidth disabled={busy}>
				{submitLabel}
			</Button>

			<Box sx={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
				{mode === "signIn" ? (
					<>
						<Button size="small" onClick={() => switchTo("signUp")}>
							Create a login
						</Button>
						<Button size="small" onClick={() => switchTo("forgot")}>
							Forgot password?
						</Button>
					</>
				) : (
					<Button size="small" onClick={() => switchTo("signIn")}>
						Back to sign in
					</Button>
				)}
			</Box>
		</Box>
	);
};
