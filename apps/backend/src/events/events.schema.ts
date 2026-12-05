import { defineEvent, defineTask, Type } from "pg-tbus";

export const userCreatedEventDef = defineEvent({
	event_name: "user.created",
	schema: Type.Object({
		userId: Type.String({ format: "uuid" }),
		email: Type.String(),
		name: Type.String(),
	}),
});

/**
 * One message for one person, its channels already chosen
 * (modules/notifications/services/notify.notifications.service.ts). The bus
 * carries it to Novu with retries, so a slow or absent Novu never slows or
 * fails the request that caused it.
 */
export const notificationRequestedEventDef = defineEvent({
	event_name: "notification.requested",
	schema: Type.Object({
		userId: Type.String({ format: "uuid" }),
		kind: Type.String(),
		title: Type.String(),
		body: Type.String(),
		path: Type.String(),
		inApp: Type.Boolean(),
		push: Type.Boolean(),
		email: Type.Boolean(),
	}),
});

export const userDeletedEventDef = defineEvent({
	event_name: "user.deleted",
	schema: Type.Object({
		userId: Type.String({ format: "uuid" }),
	}),
});

// Triggered when API usage reaches the 90% threshold.
export const subscriptionAlertWebhookTaskDef = defineTask({
	task_name: "subscription.alert_webhook",
	schema: Type.Object({
		subscriptionId: Type.String({ pattern: "^[0-9A-Z]{26}$" }),
		teamApiId: Type.String({ format: "uuid" }),
		payload: Type.Object({
			event: Type.Literal("subscription.usage_alert"),
			subscriptionId: Type.String({ pattern: "^[0-9A-Z]{26}$" }),
			teamApiId: Type.String({ format: "uuid" }),
			apiProductSku: Type.String(),
			requestsConsumed: Type.Number(),
			maxRequests: Type.Number(),
			usagePercent: Type.Number(),
			timestamp: Type.Number(),
		}),
	}),
	config: {
		retryLimit: 3,
		retryDelay: 60,
		retryBackoff: true,
		expireInSeconds: 300,
		keepInSeconds: 604800,
	},
});
