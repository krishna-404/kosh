import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import {
	appSaveZod,
	connectionZod,
	loginFinishZod,
	syncInputZod,
	syncResultZod,
} from "@connected-repo/zod-schemas/kosh/connections.zod";
import { z } from "zod";
import { finishLogin, startLogin } from "./services/login.connections.service";
import { disconnect, saveApp } from "./services/setup.connections.service";
import { getConnection } from "./services/status.connections.service";
import { syncAccount } from "./services/sync.connections.service";

// An account kept up to date from its broker's API, for any connectable
// broker (the account's broker decides which). Looking needs view; setting
// up, logging in and disconnecting need owner (the key can trade on the
// holder's behalf, even though Kosh only reads); syncing needs edit. Each
// service checks its own level.

const account = z.object({ accountId: z.string() });
const ok = z.object({ ok: z.literal(true) });

const status = rpcPortfolioProcedure
	.input(account)
	.output(connectionZod)
	.handler(({ input }) => getConnection(input.accountId));

const save = rpcPortfolioProcedure
	.input(appSaveZod)
	.output(ok)
	.handler(async ({ input }) => {
		await saveApp(input);
		return { ok: true as const };
	});

const startLoginProcedure = rpcPortfolioProcedure
	.input(account)
	.output(z.object({ loginUrl: z.string() }))
	.handler(({ input }) => startLogin(input.accountId));

const finishLoginProcedure = rpcPortfolioProcedure
	.input(loginFinishZod)
	.output(
		z.object({ loggedInAs: z.string().nullable(), tokenExpiresAt: z.number() }),
	)
	.handler(({ input }) => finishLogin(input));

const sync = rpcPortfolioProcedure
	.input(syncInputZod)
	.output(syncResultZod)
	.handler(({ input, context: { user } }) =>
		syncAccount(input, { id: user.id, name: user.name }),
	);

const disconnectProcedure = rpcPortfolioProcedure
	.input(account)
	.output(ok)
	.handler(async ({ input }) => {
		await disconnect(input.accountId);
		return { ok: true as const };
	});

export const connectionsRouter = {
	status,
	save,
	startLogin: startLoginProcedure,
	finishLogin: finishLoginProcedure,
	sync,
	disconnect: disconnectProcedure,
};
