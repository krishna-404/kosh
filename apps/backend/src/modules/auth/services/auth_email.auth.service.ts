import { isProd, isStaging } from "@backend/configs/env.config";
import { novu } from "@backend/configs/novu.config";
import { logger } from "@backend/utils/logger.utils";
import {
	triggerNotification,
	upsertSubscriber,
} from "@backend/utils/notifications.utils";

type AuthEmailKind = "verify" | "reset";

const COPY: Record<
	AuthEmailKind,
	{ subject: string; intro: string; actionLabel: string; footnote: string }
> = {
	verify: {
		subject: "Confirm your email for Kosh",
		intro: "Confirm this address to finish creating your Kosh login.",
		actionLabel: "Confirm my email",
		footnote:
			"The link works for one hour. If you didn't sign up for Kosh, ignore this email — nothing happens until the address is confirmed.",
	},
	reset: {
		subject: "Set a new Kosh password",
		intro:
			"Someone asked to set a new password for the Kosh login with this address.",
		actionLabel: "Set a new password",
		footnote:
			"The link works for one hour. If it wasn't you, ignore this email — your password stays as it is.",
	},
};

/**
 * Sends a sign-in email through Novu. Never throws: Better Auth calls this
 * without waiting (so the response time does not reveal whether an address
 * has a login), and a failure is logged rather than surfaced.
 *
 * Without Novu, development and tests log the link so a developer can follow
 * it; anywhere public the link is never logged — it is as good as a password.
 */
export function sendAuthEmail(input: {
	kind: AuthEmailKind;
	user: { id: string; email: string; name: string };
	url: string;
}): void {
	const { kind, user, url } = input;
	if (!novu) {
		if (isProd || isStaging) {
			logger.error(
				{ kind, userId: user.id },
				"Sign-in email not sent: Novu is not configured (NOVU_SECRET_KEY)",
			);
		} else {
			logger.info(
				{ kind, email: user.email, url },
				"Sign-in email (Novu not configured)",
			);
		}
		return;
	}
	void (async () => {
		await upsertSubscriber(user.id, {
			email: user.email,
			firstName: user.name,
		});
		await triggerNotification({
			workflowId: "auth-email",
			subscriberId: user.id,
			payload: { name: user.name || "there", url, ...COPY[kind] },
		});
	})().catch((err: unknown) => {
		logger.error(
			{ err, kind, userId: user.id },
			"Sign-in email failed to send",
		);
	});
}
