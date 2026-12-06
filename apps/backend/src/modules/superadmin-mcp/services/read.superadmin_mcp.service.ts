import { db } from "@backend/db/db";

/**
 * How every superadmin MCP lookup touches the database: in one READ ONLY
 * transaction. Postgres itself refuses a write inside it, so a lookup that
 * tried one (or a service it calls) fails instead of changing anything.
 */
export const readOnly = <T>(work: () => Promise<T>): Promise<T> =>
	db.$transaction({ readOnly: true }, work);
