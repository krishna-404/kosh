import { db } from "@backend/db/db";
import { getRequestContext, NO_ROWS } from "@backend/lib/request-context";
import {
	requireAccess,
	requireAccountLevel,
} from "@backend/modules/portfolio/services/access.portfolio.service";
import { loadView } from "@backend/modules/users/services/view.users.service";
import type { Scope } from "@connected-repo/zod-schemas/kosh/money.zod";
import { fnoInReturn } from "@connected-repo/zod-schemas/users/view.zod";
import { ORPCError } from "@orpc/server";
import { dayRange, daysBetween, todayInIndia } from "./dates.metrics";
import { getAccountSeries } from "./series.metrics.service";
import type { AccountSeries, ExternalFlow } from "./series.types.metrics";
import { sleeveOf } from "./sleeves.metrics";

// Which accounts a scope means, and those accounts added up into one
// selection cut to the kinds the caller's header asks for (`sleeveOf`).

// ─── Which accounts ─────────────────────────────────────────────────────

interface ResolvedScope {
	kind: Scope["kind"];
	label: string;
	accountIds: string[];
}

/** A scope → the accounts in it that the caller can see. Unknown ids read as "not found". */
export async function resolveScope(scope: Scope): Promise<ResolvedScope> {
	const ctx = requireAccess();
	const visible = ctx.accountIds.filter((id) => id !== NO_ROWS);
	const notFound = (what: string) =>
		new ORPCError("NOT_FOUND", { status: 404, message: `${what} not found` });

	switch (scope.kind) {
		case "everything":
			return {
				kind: "everything",
				label: "Everything you can see",
				accountIds: visible,
			};
		case "account": {
			requireAccountLevel(scope.id, "view");
			const account = await db.brokerAccounts.find(scope.id).select("label");
			return { kind: "account", label: account.label, accountIds: [scope.id] };
		}
		case "holder": {
			const holder = await db.persons
				.where({ id: scope.id })
				.select("displayName")
				.takeOptional();
			if (!holder) throw notFound("Person");
			return {
				kind: "holder",
				label: holder.displayName,
				accountIds: await db.brokerAccounts
					.where({ personId: scope.id })
					.pluck("id"),
			};
		}
		case "group": {
			const group = await db.accountGroups
				.where({ id: scope.id })
				.select("name")
				.takeOptional();
			if (!group) throw notFound("Group");
			return {
				kind: "group",
				label: group.name,
				accountIds: await db.accountGroupMembers
					.where({ groupId: scope.id })
					.pluck("accountId"),
			};
		}
	}
}

// ─── A selection, added up ──────────────────────────────────────────────

export interface SelectionFlow extends ExternalFlow {
	accountId: string;
}

export interface Selection {
	series: AccountSeries[];
	/** First day anything in the selection has; null when it is empty. */
	start: string | null;
	today: string;
	dates: string[];
	total: Float64Array;
	oldPrice: Uint8Array;
	/** Money in and out of the selection as a whole. */
	flows: SelectionFlow[];
	/** What fund managers charged from outside the accounts — money the holder also paid. */
	feeFlows: SelectionFlow[];
	/** F&O's result is part of the return (the header's `fnoInReturn`), not money moved. */
	fnoCounted: boolean;
}

export async function loadSelection(
	accountIds: readonly string[],
): Promise<Selection> {
	const today = todayInIndia();
	// Each account cut to the kinds the caller's header asks for.
	const { kinds } = await loadView(getRequestContext()?.userId);
	const fnoCounted = fnoInReturn(kinds);
	const [all, cashRules] = await Promise.all([
		getAccountSeries(accountIds),
		accountIds.length > 0
			? db.brokerAccounts
					.where({ id: { in: [...accountIds] } })
					.select("id", "cashFor")
			: [],
	]);
	const cashFor = new Map(cashRules.map((a) => [a.id, a.cashFor]));
	const series = all
		.filter((s) => s.start !== null)
		.map((s) => sleeveOf(s, kinds, cashFor.get(s.accountId) ?? "activity"));
	if (series.length === 0)
		return {
			series: [],
			start: null,
			today,
			dates: [],
			total: new Float64Array(0),
			oldPrice: new Uint8Array(0),
			flows: [],
			feeFlows: [],
			fnoCounted,
		};

	const start = series.map((s) => s.start as string).sort()[0] as string;
	const dates = dayRange(start, today);
	const total = new Float64Array(dates.length);
	const oldPrice = new Uint8Array(dates.length);
	for (const s of series) {
		const offset = daysBetween(start, s.start as string);
		for (let i = 0; i < s.total.length; i++) {
			total[offset + i] =
				(total[offset + i] as number) + (s.total[i] as number);
			if (s.oldPrice[i]) oldPrice[offset + i] = 1;
		}
	}

	// Money that only moved between two accounts of the selection is not money
	// in or out of it. With one leg outside, that leg still counts.
	const ids = series.map((s) => s.accountId);
	const inside = await db.transferLinks
		.where({
			isLive: true,
			same: true,
			outAccountId: { in: ids },
			inAccountId: { in: ids },
		})
		.select("outFlowId", "inFlowId");
	const internal = new Set(inside.flatMap((l) => [l.outFlowId, l.inFlowId]));
	const flows = series
		.flatMap((s) => s.flows.map((f) => ({ ...f, accountId: s.accountId })))
		.filter((f) => !internal.has(f.id))
		.sort((a, b) => a.date.localeCompare(b.date));

	const feeFlows = series
		.flatMap((s) =>
			s.managerFees.map((f) => ({
				id: `fee:${s.accountId}:${f.date}`,
				date: f.date,
				amount: f.amount,
				what: "manager_fee" as const,
				accountId: s.accountId,
			})),
		)
		.sort((a, b) => a.date.localeCompare(b.date));

	return {
		series,
		start,
		today,
		dates,
		total,
		oldPrice,
		flows,
		feeFlows,
		fnoCounted,
	};
}

/** The selection's value at the end of `date` (nothing before it starts). */
export const valueOn = (s: Selection, date: string): number => {
	if (s.start === null || date < s.start) return 0;
	const i = Math.min(daysBetween(s.start, date), s.total.length - 1);
	return s.total[i] as number;
};
