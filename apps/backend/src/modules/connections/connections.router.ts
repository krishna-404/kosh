import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import {
	dhanAppSaveZod,
	dhanConnectionZod,
	dhanLoginFinishZod,
	dhanSyncInputZod,
	syncResultZod,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { z } from "zod";
import {
	disconnectDhan,
	finishDhanLogin,
	getDhanConnection,
	saveDhanApp,
	startDhanLogin,
	syncDhan,
} from "./services/dhan.connections.service";

// An account kept up to date from Dhan's API. Looking needs view; setting
// up, logging in and disconnecting need owner (the key can trade on the
// holder's behalf, even though Kosh only reads); syncing needs edit.

const account = z.object({ accountId: z.string() });
const ok = z.object({ ok: z.literal(true) });

const dhanStatus = rpcPortfolioProcedure
	.input(account)
	.output(dhanConnectionZod)
	.handler(({ input }) => getDhanConnection(input.accountId));

const dhanSave = rpcPortfolioProcedure
	.input(dhanAppSaveZod)
	.output(ok)
	.handler(async ({ input }) => {
		await saveDhanApp(input);
		return { ok: true as const };
	});

const dhanStartLogin = rpcPortfolioProcedure
	.input(account)
	.output(z.object({ loginUrl: z.string() }))
	.handler(({ input }) => startDhanLogin(input.accountId));

const dhanFinishLogin = rpcPortfolioProcedure
	.input(dhanLoginFinishZod)
	.output(
		z.object({ loggedInAs: z.string().nullable(), tokenExpiresAt: z.number() }),
	)
	.handler(({ input }) => finishDhanLogin(input));

const dhanSync = rpcPortfolioProcedure
	.input(dhanSyncInputZod)
	.output(syncResultZod)
	.handler(({ input, context: { user } }) =>
		syncDhan(input, { id: user.id, name: user.name }),
	);

const dhanDisconnect = rpcPortfolioProcedure
	.input(account)
	.output(ok)
	.handler(async ({ input }) => {
		await disconnectDhan(input.accountId);
		return { ok: true as const };
	});

export const connectionsRouter = {
	dhanStatus,
	dhanSave,
	dhanStartLogin,
	dhanFinishLogin,
	dhanSync,
	dhanDisconnect,
};
