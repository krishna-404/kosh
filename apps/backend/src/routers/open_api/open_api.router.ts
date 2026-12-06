import { db } from "@backend/db/db";
import { subscriptionOpenApiRouter } from "@backend/modules/subscriptions/subscription.router";
import { openApiPublicProcedure } from "@backend/procedures/open_api_public.procedure";
import { zTimezone } from "@connected-repo/zod-schemas/zod_utils";
import * as z from "zod";
import { teamApiRouter } from "./team_api.router";

// Health check endpoint for OpenAPI (public - no auth required)
const healthCheck = openApiPublicProcedure
	.route({ method: "GET", tags: ["Health"] })
	.output(
		z.object({
			status: z.string(),
			timestamp: z.string(),
			dbTimezone: z.string().min(1),
			backendTimezone: z.string().min(1),
		}),
	)
	.handler(async () => {
		const backendTimezone = zTimezone.parse(
			Intl.DateTimeFormat().resolvedOptions().timeZone,
		);
		try {
			// Reaching the database and reading its time zone in one go.
			// raw-sql: a server setting, which no table holds and the ORM has no method for.
			const dbTimezoneResult =
				await db.$query`SELECT current_setting('timezone') as timezone`;
			const dbTimezone = zTimezone.parse(dbTimezoneResult.rows[0]?.timezone);
			if (!dbTimezone) {
				throw new Error("Failed to retrieve database timezone");
			}

			return {
				status: "ok",
				timestamp: new Date().toISOString(),
				dbTimezone,
				backendTimezone,
			};
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : "Unknown database error";
			throw new Error(errorMessage);
		}
	});

export const openApiRouter = {
	health: healthCheck,
	v1: {
		subscriptions: subscriptionOpenApiRouter,
		team: teamApiRouter,
	},
};
