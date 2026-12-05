import {
	ensureListedShare,
	searchListed,
} from "@backend/modules/market-data/services/scrips.market.service";
import {
	rpcPortfolioProcedure,
	rpcProtectedProcedure,
} from "@backend/procedures/protected.procedure";
import {
	isSuperAdmin,
	rpcSuperAdminProcedure,
} from "@backend/procedures/super_admin.procedure";
import {
	accountActionZod,
	newActionZod,
	reviewDecisionZod,
	reviewItemZod,
	reviewListInputZod,
	shareChoiceZod,
	shareRefZod,
	shareSearchInputZod,
} from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { listAccountActions } from "./services/account.corporate_actions.service";
import {
	createAction,
	decide,
	listForReview,
	searchShares,
} from "./services/review.corporate_actions.service";

// Splits, bonuses, mergers and demergers. Anyone who can see an account sees
// what touched it; nobody but a superadmin decides what an action did.

const ok = z.object({ ok: z.literal(true) });

// What touched an account's holdings: counted, or still being checked.
const forAccount = rpcPortfolioProcedure
	.input(z.object({ accountId: z.string() }))
	.output(z.array(accountActionZod))
	.handler(({ input }) => listAccountActions(input.accountId));

// Whether to show the review desk at all. The desk's own endpoints check again.
const canReview = rpcProtectedProcedure
	.output(z.object({ canReview: z.boolean() }))
	.handler(({ context }) => ({ canReview: isSuperAdmin(context.user) }));

const reviewList = rpcSuperAdminProcedure
	.input(reviewListInputZod)
	.output(z.array(reviewItemZod))
	.handler(({ input }) => listForReview(input));

const reviewDecide = rpcSuperAdminProcedure
	.input(reviewDecisionZod)
	.output(ok)
	.handler(async ({ input, context }) => {
		await decide(input, context.user.id);
		return { ok: true as const };
	});

// An action no feed carries, from the company's filing.
const reviewCreate = rpcSuperAdminProcedure
	.input(newActionZod)
	.output(z.object({ actionId: z.string() }))
	.handler(({ input, context }) => createAction(input, context.user.id));

// Companies to pick as a merger's or demerger's other side: known, or listed.
const reviewSearchShares = rpcSuperAdminProcedure
	.input(shareSearchInputZod)
	.output(z.array(shareChoiceZod))
	.handler(async ({ input }) => {
		const known = await searchShares(input.text);
		const listed = await searchListed(input.text);
		const knownIsins = new Set(known.flatMap((k) => (k.isin ? [k.isin] : [])));
		return [
			...known.map((k) => ({
				...k,
				isin: k.isin ?? "",
				exchanges: listed.find((l) => l.isin === k.isin)?.exchanges ?? [],
			})),
			...listed
				.filter((l) => !knownIsins.has(l.isin))
				.map((l) => ({ id: null, ...l })),
		].slice(0, 25);
	});

// A listed company nobody holds yet, made known so an action can lead to it.
const reviewAddShare = rpcSuperAdminProcedure
	.input(z.object({ isin: z.string().regex(/^IN[A-Z0-9]{9}\d$/) }))
	.output(shareRefZod)
	.handler(async ({ input }) => {
		const id = await ensureListedShare(input.isin);
		if (!id)
			throw new ORPCError("NOT_FOUND", {
				status: 404,
				message: "No listed share has that ISIN.",
			});
		const [share] = await searchShares(input.isin);
		if (!share)
			throw new ORPCError("NOT_FOUND", { status: 404, message: "Not found" });
		return share;
	});

export const corporateActionsRouter = {
	forAccount,
	canReview,
	review: {
		list: reviewList,
		decide: reviewDecide,
		create: reviewCreate,
		searchShares: reviewSearchShares,
		addShare: reviewAddShare,
	},
};
