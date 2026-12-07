import { db } from "@backend/db/db";
import { rpcProtectedProcedure } from "@backend/procedures/protected.procedure";
import { userSelectAllZod } from "@connected-repo/zod-schemas/user.zod";
import {
	baselineStateZod,
	setBaselineInputZod,
} from "@connected-repo/zod-schemas/users/baseline.zod";
import {
	deletionRequestInputZod,
	deletionStateZod,
} from "@connected-repo/zod-schemas/users/deletion.zod";
import {
	safeRateStateZod,
	setSafeRateInputZod,
} from "@connected-repo/zod-schemas/users/safe_rate.zod";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { baselineState, setBaseline } from "./services/baseline.users.service";
import {
	deletionState,
	requestDeletion,
} from "./services/deletion.users.service";
import { safeRateState, setSafeRate } from "./services/safe_rate.users.service";

const profile = rpcProtectedProcedure
	.route({ method: "GET", tags: ["Me"] })
	.output(userSelectAllZod)
	.handler(
		async ({
			context: {
				user: { id: userId },
			},
		}) => {
			return await db.users.find(userId);
		},
	);

// Where a deletion stands, and which accounts only this person owns.
const deletion = rpcProtectedProcedure
	.output(deletionStateZod)
	.handler(({ context: { user } }) => deletionState(user.id));

// Ask to be deleted: typed address to confirm, then every session ends.
const deleteAccount = rpcProtectedProcedure
	.input(deletionRequestInputZod)
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input, context: { user } }) => {
		const mine = (user.email ?? "").toLowerCase();
		if (!mine || input.confirmEmail.toLowerCase() !== mine)
			throw new ORPCError("BAD_REQUEST", {
				message: "Type your email address exactly as it shows to confirm.",
				data: { code: "EMAIL_MISMATCH" },
			});
		await requestDeletion(user.id);
		return { ok: true as const };
	});

// What every "ahead of / behind" is against, and the ones that could be chosen instead.
const baseline = rpcProtectedProcedure
	.output(baselineStateZod)
	.handler(({ context: { user } }) => baselineState(user.id));

// Compare with another benchmark from now on, everywhere.
const setBaselineProcedure = rpcProtectedProcedure
	.input(setBaselineInputZod)
	.output(baselineStateZod)
	.handler(({ input, context: { user } }) => setBaseline(user.id, input.slug));

// The no-risk rate Sharpe and Sortino measure against.
const safeRate = rpcProtectedProcedure
	.output(safeRateStateZod)
	.handler(({ context: { user } }) => safeRateState(user.id));

const setSafeRateProcedure = rpcProtectedProcedure
	.input(setSafeRateInputZod)
	.output(safeRateStateZod)
	.handler(({ input, context: { user } }) => setSafeRate(user.id, input.rate));

export const meRouter = {
	profile,
	deletion,
	deleteAccount,
	baseline,
	setBaseline: setBaselineProcedure,
	safeRate,
	setSafeRate: setSafeRateProcedure,
};
