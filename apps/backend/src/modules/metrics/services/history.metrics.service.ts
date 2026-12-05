import { db } from "@backend/db/db";
import { listAccountActions } from "@backend/modules/corporate-actions/services/account.corporate_actions.service";
import { listDividends } from "@backend/modules/dividends/services/dividends.service";
import { isinsOf } from "@backend/modules/instruments/services/isin.instruments.service";
import { costShares } from "@connected-repo/corporate-actions/holdings";
import type { ShareRef } from "@connected-repo/zod-schemas/kosh/corporate_actions.zod";
import type { ShareEvent } from "@connected-repo/zod-schemas/kosh/money.zod";
import { money } from "./dates.metrics";
import type { AccountSeries, TradePoint } from "./series.types.metrics";

// Everything that happened to one script in the accounts in view, newest
// first: buys and sells, splits, bonuses, mergers and demergers (counted, or
// being checked by Kosh's team), dividends and whether they reached the bank,
// and shares a broker put in without a trade. Each comes from the service
// that already shows it per account; this only gathers them.

const trim = (n: number): string => String(Math.round(n * 1e6) / 1e6);

/** Within a day, in the order things happen: an action and a dividend at the start of their ex-date, then trades, then a broker's credit. */
const ORDER: Record<ShareEvent["kind"], number> = {
	action: 0,
	dividend: 1,
	trade: 2,
	credit: 3,
};

export async function shareHistory(input: {
	instrumentId: string;
	series: readonly AccountSeries[];
	label: (accountId: string) => string;
}): Promise<ShareEvent[]> {
	const { instrumentId, series, label } = input;
	const events: ShareEvent[] = [];

	// Its own trades, and those in a company that became it: their cost is carried here.
	const carried: { accountId: string; trade: TradePoint }[] = [];
	for (const s of series)
		for (const t of s.trades)
			if (
				t.instrumentId === instrumentId ||
				(costShares(t.instrumentId, t.date, s.events).get(instrumentId) ?? 0) >
					1e-12
			)
				carried.push({ accountId: s.accountId, trade: t });
	const others = await shareRefs(
		carried
			.map((c) => c.trade.instrumentId)
			.filter((id) => id !== instrumentId),
	);
	for (const { accountId, trade: t } of carried)
		events.push({
			kind: "trade",
			date: t.date,
			accountId,
			accountLabel: label(accountId),
			side: t.side,
			quantity: trim(t.quantity),
			price: String(t.price),
			value: money(t.value),
			of:
				t.instrumentId === instrumentId
					? null
					: (others.get(t.instrumentId) ?? null),
			charges: t.charges === undefined ? null : money(t.charges),
		});

	// Accounts it reached: traded in, or arrived through a merger or demerger of something they held.
	const partners = await db.corporateActions
		.where({
			counterpartInstrumentId: instrumentId,
			state: { in: ["applies", "review"] },
		})
		.pluck("instrumentId");
	const touched = series
		.filter((s) =>
			s.trades.some(
				(t) =>
					t.instrumentId === instrumentId || partners.includes(t.instrumentId),
			),
		)
		.map((s) => s.accountId);

	for (const accountId of touched) {
		const accountLabel = label(accountId);
		for (const a of await listAccountActions(accountId)) {
			const out = a.share.id === instrumentId;
			if (!out && a.counterpart?.id !== instrumentId) continue;
			events.push({
				kind: "action",
				date: a.exDate,
				accountId,
				accountLabel,
				actionType: a.actionType,
				state: a.state,
				announcement: a.announcement,
				quantityBefore: a.quantityBefore,
				quantityAfter: a.quantityAfter,
				other: out ? a.counterpart : a.share,
				direction: a.counterpart ? (out ? "out" : "in") : null,
			});
		}
		const { dividends } = await listDividends(accountId);
		for (const d of dividends)
			if (d.instrumentId === instrumentId)
				events.push({
					kind: "dividend",
					date: d.exDate,
					accountId,
					accountLabel,
					quantity: d.quantity,
					amountPerShare: d.amountPerShare,
					amount: d.amount,
					capitalAmount: d.capitalAmount,
					counted: d.counted,
					state: d.state,
					receivedOn: d.receivedOn,
				});
	}

	const isins = await isinsOf(instrumentId);
	if (isins.length > 0 && touched.length > 0)
		for (const c of await db.rawShareCredits
			.where({ accountId: { in: touched }, isLive: true, isin: { in: isins } })
			.select("accountId", "creditDate", "quantity"))
			events.push({
				kind: "credit",
				date: c.creditDate,
				accountId: c.accountId,
				accountLabel: label(c.accountId),
				quantity: trim(Number(c.quantity)),
			});

	return events.sort(
		(a, b) => b.date.localeCompare(a.date) || ORDER[b.kind] - ORDER[a.kind],
	);
}

async function shareRefs(
	ids: readonly string[],
): Promise<Map<string, ShareRef>> {
	if (ids.length === 0) return new Map();
	const rows = await db.instruments
		.where({ id: { in: [...new Set(ids)] } })
		.select("id", "symbolCanonical", "name", "isin");
	return new Map(
		rows.map((i) => [
			i.id,
			{ id: i.id, symbol: i.symbolCanonical, name: i.name, isin: i.isin },
		]),
	);
}
