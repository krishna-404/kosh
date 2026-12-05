import { workflow } from "@novu/framework";

/**
 * Sign-in emails: confirm an address after a password sign-up, and set a new
 * password. Email only — the person may not be able to sign in yet, so there
 * is no in-app or push step. Needs an email provider connected in Novu.
 */
const esc = (text: string): string =>
	text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

export const authEmailWorkflow = workflow(
	"auth-email",
	async ({ step, payload }) => {
		await step.email("email", async () => ({
			subject: payload.subject,
			body: [
				`<p>Hi ${esc(payload.name)},</p>`,
				`<p>${esc(payload.intro)}</p>`,
				`<p><a href="${esc(payload.url)}">${esc(payload.actionLabel)}</a></p>`,
				`<p>${esc(payload.footnote)}</p>`,
				"<p>Kosh will never ask for your broker password or an OTP by email.</p>",
			].join(""),
		}));
	},
	{
		payloadSchema: {
			type: "object",
			properties: {
				name: { type: "string" },
				subject: { type: "string" },
				intro: { type: "string" },
				actionLabel: { type: "string" },
				url: { type: "string" },
				footnote: { type: "string" },
			},
			required: ["name", "subject", "intro", "actionLabel", "url", "footnote"],
			additionalProperties: false,
		} as const,
		name: "Sign-in emails",
		description: "Confirm an email address, or set a new password.",
	},
);
