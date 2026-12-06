import { db } from "@backend/db/db";
import { readOnly } from "./read.superadmin_mcp.service";

/**
 * What Kosh knows of a share or fund: the instrument and its other names,
 * its corporate actions, who holds it, its prices, and the actions waiting
 * for a superadmin.
 */

const CORPORATE_ACTION_COLUMNS = [
	"id",
	"instrumentId",
	"actionType",
	"exDate",
	"recordDate",
	"quantityFactor",
	"amountPerShare",
	"rawText",
	"confidence",
	"source",
	"accountId",
	"state",
	"stateReason",
	"confirmations",
	"counterpartInstrumentId",
	"costFraction",
	"reviewedAt",
	"reviewNote",
] as const;

/** A share or fund by id, ISIN, symbol, name or alias (and other ISINs of the same issue): what Kosh knows of it, and who holds it. */
export const instrument = (text: string) =>
	readOnly(async () => {
		const t = text.trim();
		const isin = t.toUpperCase();
		const instruments = await db.instruments
			.whereOneOf(
				{ id: t },
				{ isin },
				{ symbolCanonical: { contains: t } },
				{ name: { contains: t } },
				{
					id: {
						in: db.instrumentAliases
							.where({ alias: { contains: t } })
							.select("instrumentId"),
					},
				},
				// The first nine characters of an ISIN name the issuer and the kind of security.
				...(isin.length >= 9
					? [{ isin: { startsWith: isin.slice(0, 9) } }]
					: []),
			)
			.select(
				"id",
				"kind",
				"isin",
				"symbolCanonical",
				"name",
				"currency",
				"exchangeCalendar",
				"amfiCode",
				"slug",
				"priceSource",
				"trackedSince",
				"pricedFrom",
				"pricedThrough",
			)
			.order("symbolCanonical")
			.limit(20);
		const ids = instruments.map((i) => i.id);
		if (ids.length === 0) return { instruments: [] };

		const [aliases, corporateActions, holders, prices] = await Promise.all([
			db.instrumentAliases
				.where({ instrumentId: { in: ids } })
				.select(
					"instrumentId",
					"alias",
					"aliasKind",
					"broker",
					"validFrom",
					"validTo",
				),
			db.corporateActions
				.whereOneOf(
					{ instrumentId: { in: ids } },
					{ counterpartInstrumentId: { in: ids } },
				)
				.select(...CORPORATE_ACTION_COLUMNS)
				.order({ exDate: "DESC" }),
			db.trades
				.where({ isLive: true, instrumentId: { in: ids } })
				.select("instrumentId", "accountId", {
					bought: (q) => q.sum("quantity", { filter: { side: "buy" } }),
					sold: (q) => q.sum("quantity", { filter: { side: "sell" } }),
					firstTrade: (q) => q.min("tradeDate"),
					lastTrade: (q) => q.max("tradeDate"),
					trades: (q) => q.count(),
				})
				.group("instrumentId", "accountId"),
			db.priceBars
				.where({ instrumentId: { in: ids } })
				.select("instrumentId", {
					bars: (q) => q.count(),
					first: (q) => q.min("barDate"),
					last: (q) => q.max("barDate"),
				})
				.group("instrumentId"),
		]);
		const labels = new Map(
			(holders.length === 0
				? []
				: await db.brokerAccounts
						.where({ id: { in: holders.map((h) => h.accountId) } })
						.select("id", "label")
			).map((a) => [a.id, a.label]),
		);
		return {
			instruments,
			aliases,
			corporateActions,
			holders: holders.map((h) => ({
				...h,
				label: labels.get(h.accountId) ?? null,
			})),
			prices,
		};
	});

/** One instrument's closing prices over a span. */
export const prices = (input: {
	instrumentId: string;
	from?: string;
	to?: string;
	limit: number;
}) =>
	readOnly(async () =>
		db.priceBars
			.where({ instrumentId: input.instrumentId })
			.where(input.from ? { barDate: { gte: input.from } } : {})
			.where(input.to ? { barDate: { lte: input.to } } : {})
			.select("barDate", "close", "resolution", "source")
			.order({ barDate: "DESC" })
			.limit(input.limit),
	);

export type ReviewState = "review" | "applies" | "rejected" | "info" | "all";

/**
 * Corporate actions in a state (`review`: waiting for a superadmin), newest
 * first, with the sources that agree and how many accounts traded the share.
 */
export const reviewQueue = (state: ReviewState, limit: number) =>
	readOnly(async () => {
		const actions = await db.corporateActions
			.join(db.instruments, "id", "corporate_actions.instrumentId")
			.leftJoin(
				db.instruments.as("counterpart"),
				"counterpart.id",
				"corporate_actions.counterpartInstrumentId",
			)
			.where(state === "all" ? {} : { state })
			// A dividend never waits for a person: it counts as announced.
			.where(state === "review" ? { actionType: { not: "dividend" } } : {})
			.select(...CORPORATE_ACTION_COLUMNS, {
				symbol: "instruments.symbolCanonical",
				isin: "instruments.isin",
				counterpart: "counterpart.symbolCanonical",
			})
			.order({ exDate: "DESC" })
			.limit(limit);
		const shares = [...new Set(actions.map((a) => a.instrumentId))];
		const traded =
			shares.length === 0
				? []
				: await db.trades
						.where({ isLive: true, instrumentId: { in: shares } })
						.select("instrumentId", {
							accounts: (q) => q.count("accountId", { distinct: true }),
						})
						.group("instrumentId");
		const accounts = new Map(traded.map((t) => [t.instrumentId, t.accounts]));
		return actions.map((a) => ({
			...a,
			accountsTraded: accounts.get(a.instrumentId) ?? 0,
		}));
	});
