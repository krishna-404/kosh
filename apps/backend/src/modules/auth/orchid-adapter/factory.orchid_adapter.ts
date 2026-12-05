import type { Db } from "@backend/db/db";
import type { BetterAuthOptions } from "@better-auth/core";
import type {
	DBAdapter,
	DBAdapterDebugLogOption,
	DBTransactionAdapter,
} from "@better-auth/core/db/adapter";
import { createAdapterFactory } from "@better-auth/core/db/adapter";
import { createCustomAdapterOrchid } from "./custom_adapter.orchid_adapter";

interface OrchidAdapterConfig {
	/**
	 * Helps you debug issues with the adapter.
	 */
	debugLogs?: DBAdapterDebugLogOption;
	/**
	 * If the table names in the schema are plural.
	 */
	usePlural?: boolean;
}

export const orchidAdapter = (
	db: Db,
	config: OrchidAdapterConfig = {
		debugLogs: false,
		usePlural: false,
	},
) => {
	let lazyOptions: BetterAuthOptions | null = null;
	const adapterOptions = {
		adapter: createCustomAdapterOrchid(db),
		config: {
			adapterId: "orchid",
			adapterName: "Orchid ORM Adapter",
			usePlural: config.usePlural,
			debugLogs: config.debugLogs,
			supportsUUIDs: true,
			supportsJSON: true,
			supportsArrays: true,
			transaction: false as
				| false
				| (<R>(
						cb: (trx: DBTransactionAdapter<BetterAuthOptions>) => Promise<R>,
				  ) => Promise<R>),
			disableIdGeneration: true,
			// The auth tables keep timestamps as numbers (`timestampNumber`), and Better Auth checks a
			// cached session's dates as dates: every cookie-cache read failed and fell back to the
			// database (Sentry logs, ×101 since Better Auth 1.7.18 on 2026-11-17: "Cookie cache payload
			// failed schema validation"). A number on a date field leaves the adapter as a Date.
			customTransformOutput: ({
				data,
				fieldAttributes,
			}: {
				data: unknown;
				fieldAttributes: { type: unknown };
			}) =>
				fieldAttributes.type === "date" && typeof data === "number"
					? new Date(data)
					: data,
		},
	};

	adapterOptions.config.transaction = (cb) =>
		db.$transaction(() => {
			if (!lazyOptions) {
				throw new Error("No Options found in Orchid Adapter.");
			}

			const adapter = createAdapterFactory({
				config: adapterOptions.config,
				adapter: createCustomAdapterOrchid(db),
			})(lazyOptions);
			return cb(adapter);
		});

	const adapter = createAdapterFactory(adapterOptions);
	return (options: BetterAuthOptions): DBAdapter<BetterAuthOptions> => {
		lazyOptions = options;
		return adapter(options);
	};
};
