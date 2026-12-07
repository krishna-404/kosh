import {
	addEntry,
	listEntries,
	removeEntry,
} from "@backend/modules/assets/services/entries.assets.service";
import { rpcPortfolioProcedure } from "@backend/procedures/protected.procedure";
import {
	assetEntriesZod,
	assetEntryAddZod,
} from "@connected-repo/zod-schemas/kosh/assets.zod";
import { z } from "zod";

// What a person enters for something no broker reports: money in, money out,
// and what it is worth on a day. Viewers read; editors add and remove.

const entries = rpcPortfolioProcedure
	.input(z.object({ accountId: z.string() }))
	.output(assetEntriesZod)
	.handler(({ input }) => listEntries(input.accountId));

const add = rpcPortfolioProcedure
	.input(assetEntryAddZod)
	.output(z.object({ id: z.string() }))
	.handler(({ input }) => addEntry(input));

const remove = rpcPortfolioProcedure
	.input(z.object({ entryId: z.string() }))
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input }) => {
		await removeEntry(input.entryId);
		return { ok: true as const };
	});

export const assetsRouter = { entries, add, remove };
