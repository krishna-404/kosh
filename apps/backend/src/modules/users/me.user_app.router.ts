import { db } from "@backend/db/db";
import { rpcProtectedProcedure } from "@backend/procedures/protected.procedure";
import { userSelectAllZod } from "@connected-repo/zod-schemas/user.zod";
import {
	deletionRequestInputZod,
	deletionStateZod,
} from "@connected-repo/zod-schemas/users/deletion.zod";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import {
	deletionState,
	requestDeletion,
} from "./services/deletion.users.service";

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

export const meRouter = {
	profile,
	deletion,
	deleteAccount,
};
