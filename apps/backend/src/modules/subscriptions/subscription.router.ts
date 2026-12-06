import { db } from "@backend/db/db";
import { openApiAuthProcedure } from "@backend/procedures/open_api_auth.procedure";
import { calculateSubscriptionParams } from "@backend/utils/calculate_subscription_params.utils";
import {
	subscriptionApiCreateInputZod,
	subscriptionGetActiveByTeamUserZod,
	subscriptionSelectAllZod,
} from "@connected-repo/zod-schemas/subscription.zod";
import { z } from "zod";

const DAY_MS = 86_400_000;

const createSubscription = openApiAuthProcedure
	.route({ method: "POST", tags: ["Subscriptions"] })
	.input(subscriptionApiCreateInputZod)
	.output(subscriptionSelectAllZod)
	.handler(
		async ({
			input: { apiProductQuantity, apiProductSku, teamUserReferenceId },
			context: { teamApi },
		}) => {
			if (!teamApi.allowApiSubsCreationForSkus.includes(apiProductSku)) {
				throw new Error("API subscription creation not allowed for this SKU");
			}

			const { maxRequests, validityDays } = calculateSubscriptionParams(
				apiProductSku,
				apiProductQuantity,
			);

			return await db.subscriptions.create({
				apiProductQuantity,
				apiProductSku,
				expiresAt: Date.now() + validityDays * DAY_MS,
				maxRequests,
				requestsConsumed: 0,
				teamApiId: teamApi.teamApiId,
				teamUserReferenceId,
			});
		},
	);

const getActiveSubscriptions = openApiAuthProcedure
	.route({ method: "GET", tags: ["Subscriptions"] })
	.input(subscriptionGetActiveByTeamUserZod)
	.output(z.array(subscriptionSelectAllZod))
	.handler(
		async ({
			input: { apiProductSku, teamUserReferenceId },
			context: { teamApi },
		}) => {
			return await db.subscriptions
				.selectAll()
				.where({
					teamApiId: teamApi.teamApiId,
					teamUserReferenceId,
					expiresAt: { gt: new Date() },
					requestsConsumed: { lt: db.subscriptions.column("maxRequests") },
					// Left out when not asked for (Orchid ignores an undefined condition).
					apiProductSku: apiProductSku || undefined,
				})
				.order({ createdAt: "DESC" });
		},
	);

export const subscriptionOpenApiRouter = {
	create: createSubscription,
	active: getActiveSubscriptions,
};
