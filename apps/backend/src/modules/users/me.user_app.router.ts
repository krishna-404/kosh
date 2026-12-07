import { db } from "@backend/db/db";
import {
	rpcPortfolioProcedure,
	rpcProtectedProcedure,
} from "@backend/procedures/protected.procedure";
import { userSelectAllZod } from "@connected-repo/zod-schemas/user.zod";
import {
	deletionRequestInputZod,
	deletionStateZod,
} from "@connected-repo/zod-schemas/users/deletion.zod";
import {
	safeRateStateZod,
	setSafeRateInputZod,
} from "@connected-repo/zod-schemas/users/safe_rate.zod";
import {
	baselineSearchInputZod,
	baselineSearchZod,
	setViewInputZod,
	viewStateZod,
} from "@connected-repo/zod-schemas/users/view.zod";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { searchBaselines } from "./services/baseline_search.users.service";
import {
	deletionState,
	requestDeletion,
} from "./services/deletion.users.service";
import { safeRateState, setSafeRate } from "./services/safe_rate.users.service";
import { setView, viewState } from "./services/view.users.service";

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

// How every page looks at the money: the period or days picked, what it is
// compared with (the main baseline first) and which kinds count. Naming one's
// own accounts, people and groups needs their access, hence the portfolio procedure.
const view = rpcPortfolioProcedure
	.output(viewStateZod)
	.handler(({ context: { user } }) => viewState(user.id));

const setViewProcedure = rpcPortfolioProcedure
	.input(setViewInputZod)
	.output(viewStateZod)
	.handler(({ input, context: { user } }) => setView(user.id, input));

// What could be compared with, for a few typed letters.
const baselineSearch = rpcPortfolioProcedure
	.input(baselineSearchInputZod)
	.output(baselineSearchZod)
	.handler(({ input }) => searchBaselines(input.text));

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
	view,
	setView: setViewProcedure,
	baselineSearch,
	safeRate,
	setSafeRate: setSafeRateProcedure,
};
