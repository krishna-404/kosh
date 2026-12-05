import { env } from "@backend/configs/env.config";

const databaseURL = `postgres://${env.DB_USER}:${env.DB_PASSWORD}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`;

export const dbConfig = {
	databaseURL,
	connectRetry: true as const,
	generatorIgnore: {
		schemas: ["tbus"],
	},
	// Uncomment when you actually need schema-scoped tables. Requires the schema
	// to exist in the DB (CREATE SCHEMA <name>) before migrations run, and a
	// DB_SCHEMA entry re-added to env.config.ts + the .env files.
	// schema: env.DB_SCHEMA,
	// pg pool size. node-postgres defaults to 10 which is too tight under
	// concurrent oRPC traffic on a shared cluster — see DB_POOL_SIZE in env.config.ts.
	max: env.DB_POOL_SIZE,
	// Connections are kept warm (ported from MyPropInfo, where most of a
	// ~200 ms call was opening a connection after node-postgres's 10 s idle
	// default closed the last one). Idle ones live 5 minutes, a few are never
	// closed for being idle, and TCP keep-alive stops the network from
	// dropping them silently.
	idleTimeoutMillis: 5 * 60_000,
	min: Math.min(4, env.DB_POOL_SIZE),
	keepAlive: true,
	ssl: false,
};
