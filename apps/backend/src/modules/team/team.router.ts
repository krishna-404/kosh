import { todayInIndia } from "@backend/modules/metrics/services/dates.metrics";
import { rpcSuperAdminProcedure } from "@backend/procedures/super_admin.procedure";
import { feedsZod } from "@connected-repo/zod-schemas/kosh/feeds.zod";
import { getFeeds } from "./services/feeds.team.service";

// Kosh's team only: how every source and job Kosh depends on is doing.
const feeds = rpcSuperAdminProcedure
	.output(feedsZod)
	.handler(() => getFeeds(todayInIndia()));

export const teamRouter = { feeds };
