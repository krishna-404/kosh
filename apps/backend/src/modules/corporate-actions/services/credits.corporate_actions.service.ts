import { db } from "@backend/db/db";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
import {
	creditConfirms,
	creditFactor,
} from "@connected-repo/corporate-actions/verify";
import { heldGoingInto, loadBooks } from "./holdings.corporate_actions.service";

// Shares a broker credited that no known action explains. Each becomes a
// row for a superadmin — the only way to learn of a bonus on a share NSE's
// feed does not carry (one listed only on BSE), or of a demerger's new
// company. Never applied by itself: it is one broker's books.

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number): string =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
const shown = (n: number): string => String(Math.round(n * 10_000) / 10_000);

/** Returns how many new rows were made for review. A system job, idempotent. */
export async function explainCredits(): Promise<number> {
	const credits = await db.rawShareCredits
		.unscope("default")
		.where({ isLive: true })
		.order({ creditDate: "ASC" })
		.select(
			"accountId",
			"creditDate",
			"isin",
			"brokerSecurityId",
			"brokerSymbol",
			"quantity",
		);
	if (credits.length === 0) return 0;

	const byIsin = await findInstrumentsByIsin(
		credits.flatMap((c) => (c.isin ? [c.isin] : [])),
	);
	const sids = credits.flatMap((c) =>
		!c.isin && c.brokerSecurityId ? [c.brokerSecurityId] : [],
	);
	const bySid = new Map(
		(sids.length > 0
			? await db.instrumentAliases
					.where({ aliasKind: "broker_security_id", alias: { in: sids } })
					.select("alias", "instrumentId")
			: []
		).map((a) => [a.alias, a.instrumentId]),
	);
	const located = credits.flatMap((c) => {
		const instrumentId =
			(c.isin && byIsin.get(c.isin)) ||
			(c.brokerSecurityId && bySid.get(c.brokerSecurityId));
		return instrumentId ? [{ ...c, instrumentId }] : [];
	});
	if (located.length === 0) return 0;

	const instrumentIds = [...new Set(located.map((c) => c.instrumentId))];
	const actions = await db.corporateActions.where({
		instrumentId: { in: instrumentIds },
		state: { not: "rejected" },
	}).whereSql`"quantity_factor" IS NOT NULL AND "quantity_factor" > 0`.select(
		"instrumentId",
		"exDate",
		"quantityFactor",
		"source",
		"counterpartInstrumentId",
	);
	const books = await loadBooks([...new Set(located.map((c) => c.accountId))]);

	let made = 0;
	for (const c of located) {
		const quantity = Number(c.quantity);
		const book = books.get(c.accountId);
		const heldBefore =
			heldGoingInto(book, c.creditDate).get(c.instrumentId) ?? 0;
		const explained = actions.some((a) => {
			if (
				a.instrumentId !== c.instrumentId ||
				a.exDate > addDays(c.creditDate, 3) ||
				a.exDate < addDays(c.creditDate, -45)
			)
				return false;
			if (a.source === "evidence") return true; // Already waiting for a superadmin.
			const before = heldGoingInto(book, a.exDate).get(c.instrumentId) ?? 0;
			return creditConfirms(Number(a.quantityFactor), a.exDate, {
				date: c.creditDate,
				heldBefore: before,
				quantity,
			});
		});
		// A merger's or demerger's new shares land on the counterpart, held none of before.
		const fromMerger = actions.some(
			(a) =>
				a.counterpartInstrumentId === c.instrumentId &&
				a.exDate >= addDays(c.creditDate, -45) &&
				a.exDate <= addDays(c.creditDate, 3),
		);
		if (explained || fromMerger) continue;

		const factor = creditFactor(heldBefore, quantity);
		const already = await db.corporateActions
			.where({
				instrumentId: c.instrumentId,
				source: "evidence",
				exDate: {
					gte: addDays(c.creditDate, -3),
					lte: addDays(c.creditDate, 3),
				},
			})
			.exists();
		if (already) continue;
		await db.corporateActions.create({
			instrumentId: c.instrumentId,
			actionType: "share_credit",
			exDate: c.creditDate,
			quantityFactor: factor === null ? null : String(factor),
			rawText:
				factor === null
					? `A broker credited ${shown(quantity)} ${c.brokerSymbol} shares without a trade, with none held`
					: `A broker credited ${shown(quantity)} ${c.brokerSymbol} shares without a trade to a holding of ${shown(heldBefore)} (×${shown(factor)})`,
			confidence: "low",
			source: "evidence",
			accountId: c.accountId,
			state: "review",
			stateReason: "A broker credited shares no announcement explains",
			confirmations: [{ source: "broker_credit", factor }],
		});
		actions.push({
			instrumentId: c.instrumentId,
			exDate: c.creditDate,
			quantityFactor: factor === null ? null : String(factor),
			source: "evidence",
			counterpartInstrumentId: null,
		});
		made++;
	}
	return made;
}
