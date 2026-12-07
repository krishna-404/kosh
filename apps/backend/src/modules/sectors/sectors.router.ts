import { rpcSuperAdminProcedure } from "@backend/procedures/super_admin.procedure";
import {
	indexChoiceZod,
	searchTextZod,
	sectorListZod,
	sectorShareZod,
	setSectorIndexInputZod,
	setShareSectorInputZod,
} from "@connected-repo/zod-schemas/kosh/sector_admin.zod";
import { z } from "zod";
import {
	listSectors,
	searchIndexChoices,
	setSectorIndex,
} from "./services/desk.sectors.service";
import {
	searchSectorShares,
	setShareSector,
} from "./services/shares.sectors.service";

// Kosh's team only (`SUPER_ADMIN_EMAILS`): what each sector is compared
// with, and a share's sector set by hand.

const list = rpcSuperAdminProcedure
	.output(sectorListZod)
	.handler(() => listSectors());

const searchIndex = rpcSuperAdminProcedure
	.input(searchTextZod)
	.output(z.array(indexChoiceZod))
	.handler(({ input }) => searchIndexChoices(input.text));

const setIndex = rpcSuperAdminProcedure
	.input(setSectorIndexInputZod)
	.output(z.object({ ok: z.literal(true) }))
	.handler(async ({ input, context }) => {
		await setSectorIndex(input.sector, input.pick, context.user.id);
		return { ok: true as const };
	});

const searchShares = rpcSuperAdminProcedure
	.input(searchTextZod)
	.output(z.array(sectorShareZod))
	.handler(({ input }) => searchSectorShares(input.text));

const setShare = rpcSuperAdminProcedure
	.input(setShareSectorInputZod)
	.output(sectorShareZod)
	.handler(({ input, context }) =>
		setShareSector(input.instrumentId, input.sector, context.user.id),
	);

export const sectorsRouter = {
	list,
	searchIndex,
	setIndex,
	searchShares,
	setShare,
};
