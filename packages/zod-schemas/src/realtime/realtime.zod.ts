import { z } from "zod";

/**
 * What the session's one live stream says (ported from MyPropInfo's
 * realtime, on Postgres instead of Redis). Never a figure: only that
 * something changed, so the app reads it again. `ping` keeps proxies from
 * closing a quiet stream.
 */
export const realtimeEventZod = z.object({
	type: z.enum(["ledger", "access", "prices", "ping"]),
});

export type RealtimeEvent = z.infer<typeof realtimeEventZod>;

/** A change as it travels between server processes (`pg_notify`). */
export const realtimeChangeZod = z.discriminatedUnion("type", [
	/** An account's ledger changed: an upload, an undo, an answer, a fee. */
	z.object({ type: z.literal("ledger"), accountId: z.string() }),
	/** Who can see what changed for these people. */
	z.object({ type: z.literal("access"), userIds: z.array(z.string()) }),
	/** New prices arrived: every figure may have moved. */
	z.object({ type: z.literal("prices") }),
]);

export type RealtimeChange = z.infer<typeof realtimeChangeZod>;
