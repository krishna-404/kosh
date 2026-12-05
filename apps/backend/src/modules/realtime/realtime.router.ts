import { rpcProtectedProcedure } from "@backend/procedures/protected.procedure";
import { realtimeEventZod } from "@connected-repo/zod-schemas/realtime/realtime.zod";
import { eventIterator } from "@orpc/server";
import { streamFor } from "./services/realtime.service";

/**
 * `realtime.subscribe`: the session's one live stream (an oRPC event
 * iterator, ported from MyPropInfo). nginx serves `/api/` unbuffered with a
 * long read timeout; the stream pings every 25 s inside that.
 */
export const realtimeRouter = {
	subscribe: rpcProtectedProcedure
		.output(eventIterator(realtimeEventZod))
		.handler(async function* ({ context: { user }, signal }) {
			yield* streamFor(user.id, signal);
		}),
};
