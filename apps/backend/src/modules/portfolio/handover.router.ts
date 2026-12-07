import {
	acceptHandover,
	cancelHandover,
	declineHandover,
	type HandoverResult,
	listHandovers,
	offerHandover,
} from "@backend/modules/portfolio/services/handover.portfolio.service";
import { notifyHandover } from "@backend/modules/portfolio/services/notify.portfolio.service";
import { announceQuietly } from "@backend/modules/realtime/services/realtime.service";
import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import {
	handoverIdZod,
	handoverOfferZod,
	handoverZod,
} from "@connected-repo/zod-schemas/kosh/handover.zod";
import { z } from "zod";

// Handing an account, or all of a holder's accounts, to someone else. The
// rules are in services/handover.portfolio.service.ts; this file wires them
// up and tells the other side.

const ok = z.object({ ok: z.literal(true) });
const both = (r: HandoverResult) => ({
	type: "access" as const,
	userIds: [r.fromUserId, r.toUserId],
});

const offer = rpcPortfolioProcedure
	.input(handoverOfferZod)
	.output(z.object({ handoverId: z.string() }))
	.handler(async ({ input, context: { user } }) => {
		const result = await offerHandover(input);
		announceQuietly({ type: "access", userIds: [user.id, result.toUserId] });
		notifyHandover({
			step: "offered",
			fromUserId: user.id,
			toUserId: result.toUserId,
			accountId: input.target.accountId ?? null,
			personId: input.target.personId ?? null,
			keepView: input.keepView,
			by: user,
		});
		return { handoverId: result.handoverId };
	});

const list = rpcPortfolioProcedure
	.output(z.array(handoverZod))
	.handler(() => listHandovers());

const accept = rpcPortfolioProcedure
	.input(handoverIdZod)
	.output(ok)
	.handler(async ({ input, context: { user } }) => {
		const result = await acceptHandover(input.handoverId);
		announceQuietly(both(result));
		notifyHandover({ step: "accepted", ...result, by: user });
		return { ok: true as const };
	});

const decline = rpcPortfolioProcedure
	.input(handoverIdZod)
	.output(ok)
	.handler(async ({ input, context: { user } }) => {
		const result = await declineHandover(input.handoverId);
		announceQuietly(both(result));
		notifyHandover({ step: "declined", ...result, by: user });
		return { ok: true as const };
	});

const cancel = rpcPortfolioProcedure
	.input(handoverIdZod)
	.output(ok)
	.handler(async ({ input }) => {
		announceQuietly(both(await cancelHandover(input.handoverId)));
		return { ok: true as const };
	});

export const handoverRouter = { offer, list, accept, decline, cancel };
