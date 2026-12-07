import { workflow } from "@novu/framework";
import { emailLayout } from "../lib/email";

/** What the email's button says, per kind. */
const CTA: Record<string, string> = {
	access_shared: "Open Kosh",
	access_changed: "See your access",
	statement_added: "See the statement",
	questions_waiting: "Answer the questions",
	upload_undone: "See the account",
	broker_login_ended: "Log in again",
	team_alert: "See what failed",
	team_digest: "Open the reviewers’ desk",
};

/**
 * Every message Kosh sends about what people did (ported from MyPropInfo):
 * the server has already chosen the channels from the person's choices
 * (`zod-schemas/notifications/notifications.ts`), and each step runs only when
 * its channel is on. None carries an amount. Kosh's team (superadmins) gets
 * its alerts and daily list through the same workflow.
 */
export const activityWorkflow = workflow(
	"activity",
	async ({ step, payload }) => {
		await step.inApp(
			"in-app",
			async () => ({
				subject: payload.title,
				body: payload.body,
				redirect: { url: payload.path },
			}),
			{ skip: () => !payload.inApp },
		);
		// Firebase shows the push itself, so where a tap goes rides in its
		// web-push fields: `data.url` for the app's own handler, `fcmOptions.link`
		// for Firebase's.
		await step.push(
			"push",
			async () => ({ subject: payload.title, body: payload.body }),
			{
				skip: () => !payload.push,
				providers: {
					fcm: async () => ({
						_passthrough: {
							body: {
								data: { url: payload.path, kind: payload.kind },
								webpush: { fcmOptions: { link: payload.url } },
							},
						},
					}),
				},
			},
		);
		await step.email(
			"email",
			async () => ({
				subject: payload.title,
				body: emailLayout({
					preheader: payload.body,
					title: payload.title,
					body: payload.body,
					cta: { url: payload.url, label: CTA[payload.kind] ?? "Open Kosh" },
					settingsUrl: `${new URL(payload.url).origin}/profile/notifications`,
				}),
			}),
			{ skip: () => !payload.email },
		);
	},
	{
		payloadSchema: {
			type: "object",
			properties: {
				kind: { type: "string" },
				title: { type: "string" },
				body: { type: "string" },
				path: { type: "string" },
				url: { type: "string" },
				inApp: { type: "boolean" },
				push: { type: "boolean" },
				email: { type: "boolean" },
			},
			required: [
				"kind",
				"title",
				"body",
				"path",
				"url",
				"inApp",
				"push",
				"email",
			],
			additionalProperties: false,
		} as const,
		name: "Activity",
		description:
			"Sharing, access changes, statements, questions and undone uploads, and the team's alerts and daily list, on the channels each person chose.",
	},
);
