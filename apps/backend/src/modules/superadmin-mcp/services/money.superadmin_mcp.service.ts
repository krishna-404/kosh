import { db } from "@backend/db/db";
import { requestContext } from "@backend/lib/request-context";
import { getCharges } from "@backend/modules/metrics/services/charges.metrics.service";
import { getHoldings } from "@backend/modules/metrics/services/holdings.metrics.service";
import { getReturns } from "@backend/modules/metrics/services/returns.metrics.service";
import { loadAccess } from "@backend/modules/portfolio/services/access.portfolio.service";
import type { CashFlowClassification } from "@connected-repo/zod-schemas/enums.zod";
import type { Period } from "@connected-repo/zod-schemas/kosh/money.zod";
import { readOnly } from "./read.superadmin_mcp.service";

/**
 * One account's money, line by line and as its owner is shown it: the
 * ledger with what Kosh made of each line, the trades, the cash flows by
 * kind, and the figures (returns, holdings, charges) the app computes.
 */

interface Span {
	accountId: string;
	/** YYYY-MM-DD, inclusive. */
	from?: string;
	to?: string;
	limit: number;
}

const inSpan = ({ from, to }: Span) =>
	from || to
		? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) }
		: undefined;

/** Ledger lines, each with the cash flow Kosh classified it as and the rule that did it. */
export const ledger = (span: Span & { narration?: string }) =>
	readOnly(async () => {
		const dates = inSpan(span);
		const lines = await db.rawLedgerLines
			.where({ accountId: span.accountId, isLive: true })
			.where(dates ? { postedDate: dates } : {})
			.where(span.narration ? { narration: { contains: span.narration } } : {})
			.select(
				"id",
				"postedDate",
				"valueDate",
				"lineNo",
				"narration",
				"debit",
				"credit",
				"runningBalance",
				"brokerVoucherId",
				"batchId",
			)
			.order("postedDate", "lineNo")
			.limit(span.limit);
		const flows =
			lines.length === 0
				? []
				: await db.cashFlows
						.join(db.events, "id", "cash_flows.classifiedEventId")
						.where({
							isLive: true,
							sourceLedgerLineId: { in: lines.map((l) => l.id) },
						})
						.select("sourceLedgerLineId", "classification", "amount", {
							rule: (q) => q.get("events.payload").jsonPathQueryFirst("$.rule"),
						});
		const byLine = new Map(flows.map((f) => [f.sourceLedgerLineId, f]));
		return lines.map(({ id, ...line }) => {
			const flow = byLine.get(id);
			return {
				...line,
				classification: flow?.classification ?? null,
				flowAmount: flow?.amount ?? null,
				rule: flow?.rule ?? null,
			};
		});
	});

/** Trades, with the share each was in. */
export const trades = (span: Span & { instrumentId?: string }) =>
	readOnly(async () => {
		const dates = inSpan(span);
		return db.trades
			.join(db.instruments, "id", "trades.instrumentId")
			.where({ accountId: span.accountId, isLive: true })
			.where(dates ? { tradeDate: dates } : {})
			.where(span.instrumentId ? { instrumentId: span.instrumentId } : {})
			.select(
				"id",
				"tradeDate",
				"side",
				"quantity",
				"price",
				"grossValue",
				"totalCharges",
				"netValue",
				"instrumentId",
				"rawTradeId",
				{ symbol: "instruments.symbolCanonical", isin: "instruments.isin" },
			)
			.order("tradeDate", "id")
			.limit(span.limit);
	});

/** Cash flows summed by kind (and the rows of one kind, when asked). */
export const cashFlows = (
	span: Span & { classification?: CashFlowClassification },
) =>
	readOnly(async () => {
		const dates = inSpan(span);
		const flows = db.cashFlows
			.where({ accountId: span.accountId, isLive: true })
			.where(dates ? { flowDate: dates } : {});
		const [byKind, rows] = await Promise.all([
			flows
				.select("classification", {
					flows: (q) => q.count(),
					total: (q) => q.sum("amount"),
					first: (q) => q.min("flowDate"),
					last: (q) => q.max("flowDate"),
				})
				.group("classification")
				.order("classification"),
			span.classification
				? flows
						.where({ classification: span.classification })
						.select(
							"id",
							"flowDate",
							"amount",
							"origin",
							"sourceLedgerLineId",
							"transferPairId",
						)
						.order("flowDate")
						.limit(span.limit)
				: Promise.resolve(null),
		]);
		return { byKind, rows };
	});

/**
 * Returns, holdings and what trading cost, computed exactly as the app
 * computes them for the account's owner.
 */
export const figures = (accountId: string, period: Period) =>
	readOnly(async () => {
		const owner = await db.accessGrants
			.leftJoin(db.users, "id", "access_grants.userId")
			.where({ revokedAt: null, level: "owner", userId: { not: null } })
			.whereOneOf(
				{ accountId },
				{
					personId: db.brokerAccounts.find(accountId).get("personId"),
				},
			)
			.select("userId", { email: "users.email" })
			.takeOptional();
		if (!owner?.userId)
			return {
				asUser: null,
				note: "No one owns this account, so there is no one to compute it for.",
			};
		const access = await loadAccess({ id: owner.userId, email: owner.email });
		const scope = { kind: "account" as const, id: accountId };
		return requestContext.run(access, async () => ({
			asUser: owner.email ?? owner.userId,
			returns: await getReturns(scope, period),
			holdings: await getHoldings(scope, true, period, null),
			charges: await getCharges(scope, period),
		}));
	});
