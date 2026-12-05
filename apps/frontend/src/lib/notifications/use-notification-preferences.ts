import {
	anyEmailOn,
	type NotificationPreferences,
	withAllEmail,
} from "@connected-repo/zod-schemas/notifications/notifications";
import { NOTIFICATIONS_COPY } from "@frontend/copy/notifications.copy";
import { notify } from "@frontend/utils/notify";
import { orpc } from "@frontend/utils/orpc.tanstack.client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * The person's notification choices (ported from MyPropInfo): read once,
 * changed at once on screen, put back if the save fails.
 */
export function useNotificationPreferences() {
	const queryClient = useQueryClient();
	const key = orpc.notifications.preferences.queryKey();
	const query = useQuery(orpc.notifications.preferences.queryOptions());
	const update = useMutation(
		orpc.notifications.setPreferences.mutationOptions({
			onMutate: async (next) => {
				await queryClient.cancelQueries({ queryKey: key });
				const previous = queryClient.getQueryData<NotificationPreferences>(key);
				queryClient.setQueryData(key, next);
				return { previous };
			},
			onSuccess: (saved) => queryClient.setQueryData(key, saved),
			onError: (_error, _next, context) => {
				queryClient.setQueryData(key, context?.previous);
				notify(NOTIFICATIONS_COPY.failed);
			},
		}),
	);
	const preferences = query.data;
	return {
		query,
		preferences,
		isSaving: update.isPending,
		save: (next: NotificationPreferences) => update.mutate(next),
		/** The one "Email" switch: on when any kind emails. */
		isEmailOn: preferences ? anyEmailOn(preferences) : false,
		setAllEmail: (isOn: boolean) => {
			if (preferences) update.mutate(withAllEmail(preferences, isOn));
		},
	};
}
