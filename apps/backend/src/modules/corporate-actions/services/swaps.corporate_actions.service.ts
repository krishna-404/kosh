import { db } from "@backend/db/db";
import { findInstrumentsByIsin } from "@backend/modules/instruments/services/isin.instruments.service";
import { ensureListedShare } from "@backend/modules/market-data/services/scrips.market.service";
import { addDays } from "@backend/modules/metrics/services/dates.metrics";
import { swapTerms } from "@connected-repo/corporate-actions/swap";
import { heldGoingInto, loadBooks } from "./holdings.corporate_actions.service";

// One company's shares turned into another's in an account with no trade:
// held shares gone from the holdings statement, and shares of a company never
// bought in their place. That is a merger (an amalgamation, a scheme) the
// exchange's feed did not carry — NSE's carries none, and a share listed only
// on BSE has no feed at all. Kosh proposes it to a superadmin with the terms
// the account's own numbers imply; nothing counts until they decide
// (ADR-025). A system job, idempotent.

/** A share whose prices stopped this many days before the statement has ceased to trade. */
const STOPPED_DAYS = 5;
/** Kinds that already say what became of a share. */
const ENDINGS = [
	"merger",
	"demerger",
	"arrangement",
	"capital_reduction",
	"extinguishment",
	"delisting",
];
const shown = (n: number): string => String(Math.round(n * 10_000) / 10_000);

/** How a swap's counts are written on its holdings confirmation: "31 → 356". */
const countsWords = (out: number, arrived: number): string =>
	`${shown(out)} → ${shown(arrived)}`;
/** The counts back from those words. */
export function countsOf(
	detail: string | undefined,
): { out: number; arrived: number } | null {
	const m = /^(\d+(?:\.\d+)?) → (\d+(?:\.\d+)?)$/.exec(detail ?? "");
	return m ? { out: Number(m[1]), arrived: Number(m[2]) } : null;
}

interface Arrival {
	isin: string;
	symbol: string;
	quantity: number;
	instrumentId: string | null;
}

/** Returns how many mergers were proposed for review. */
export async function proposeSwaps(): Promise<number> {
	const latest = await db.rawHoldingsSnapshots
		.unscope("default")
		.where({ isLive: true })
		.select("accountId", { asOf: (q) => q.max("asOf") })
		.group("accountId");
	if (latest.length === 0) return 0;
	const books = await loadBooks(latest.map((r) => r.accountId));

	let made = 0;
	for (const { accountId, asOf } of latest) {
		if (!asOf) continue;
		const reported = await db.rawHoldingsSnapshots
			.unscope("default")
			.where({ accountId, isLive: true, asOf })
			.select("isin", "brokerSymbol", "quantity");
		const held = heldGoingInto(books.get(accountId), addDays(asOf, 1));
		const byIsin = await findInstrumentsByIsin(
			reported.flatMap((r) => (r.isin ? [r.isin] : [])),
		);

		// Shares that came in without a trade, and held shares the statement no longer shows.
		const onStatement = new Set<string>();
		const arrived: Arrival[] = [];
		for (const row of reported) {
			const instrumentId = (row.isin && byIsin.get(row.isin)) || null;
			if (instrumentId) onStatement.add(instrumentId);
			const quantity = Number(row.quantity);
			if (
				row.isin &&
				quantity > 0 &&
				(instrumentId === null || (held.get(instrumentId) ?? 0) <= 1e-9)
			)
				arrived.push({
					isin: row.isin,
					symbol: row.brokerSymbol,
					quantity,
					instrumentId,
				});
		}
		const left = [...held].filter(
			([id, quantity]) => quantity > 1e-9 && !onStatement.has(id),
		);
		if (left.length === 0 || arrived.length === 0) continue;

		// A share that still trades and is gone was sold or moved out; one whose prices stopped ceased to be.
		const lastBar = new Map(
			(
				await db.priceBars
					.where({ instrumentId: { in: left.map(([id]) => id) } })
					.select("instrumentId", { last: (q) => q.max("barDate") })
					.group("instrumentId")
			).map((r) => [r.instrumentId, r.last]),
		);
		const stopped = left.filter(([id]) => {
			const last = lastBar.get(id);
			return !last || last < addDays(asOf, -STOPPED_DAYS);
		});
		// Two shares gone at once cannot be told apart by numbers alone.
		if (stopped.length !== 1) continue;
		const [outId, outQuantity] = stopped[0] as [string, number];
		const last = lastBar.get(outId) ?? null;

		const into = await pickArrival(accountId, arrived, last);
		if (!into) continue;
		const intoId = into.instrumentId ?? (await ensureListedShare(into.isin));
		if (!intoId) continue;

		// Something already says what became of it, or this pairing was turned down.
		const known = await db.corporateActions
			.where({
				instrumentId: outId,
				actionType: { in: ENDINGS },
				exDate: { gte: addDays(last ?? asOf, -60) },
			})
			.where({
				OR: [
					{ state: { not: "rejected" } },
					{ counterpartInstrumentId: intoId },
				],
			})
			.exists();
		if (known) continue;

		const terms = swapTerms(outQuantity, into.quantity);
		if (!terms) continue;
		const out = await db.instruments
			.where({ id: outId })
			.select("symbolCanonical")
			.take();
		await db.corporateActions.create({
			instrumentId: outId,
			actionType: "merger",
			// The day after its last price: the record date, near enough, for a share that stopped trading for it.
			exDate: last ? addDays(last, 1) : asOf,
			quantityFactor: String(terms.factor),
			rawText: `${shown(outQuantity)} ${out.symbolCanonical} shares left an account and ${shown(into.quantity)} ${into.symbol} shares came in, neither by a trade${terms.ratio ? ` (${terms.ratio})` : ""} — holdings statement of ${asOf}`,
			// High only when the counts fit one ratio alone.
			confidence: terms.exact ? "high" : "low",
			source: "evidence",
			accountId,
			state: "review",
			stateReason:
				"Read from one account's holdings: check the company's scheme for the ratio and the record date",
			confirmations: [
				{
					source: "holdings",
					factor: terms.factor,
					detail: countsWords(outQuantity, into.quantity),
				},
			],
			counterpartInstrumentId: intoId,
			costFraction: "1",
		});
		made++;
	}
	return made;
}

/**
 * The share that took the old one's place: the only one that arrived, or the
 * only one a broker credited around the day the old one stopped trading.
 */
async function pickArrival(
	accountId: string,
	arrived: Arrival[],
	last: string | null,
): Promise<Arrival | null> {
	if (arrived.length === 1) return arrived[0] as Arrival;
	const credits = await db.rawShareCredits
		.unscope("default")
		.where({
			accountId,
			isLive: true,
			isin: { in: arrived.map((a) => a.isin) },
		})
		.select("isin", "creditDate");
	const near = credits.filter(
		(c) =>
			!last ||
			(c.creditDate >= addDays(last, -5) && c.creditDate <= addDays(last, 45)),
	);
	const isins = new Set(near.map((c) => c.isin));
	return isins.size === 1
		? (arrived.find((a) => isins.has(a.isin)) ?? null)
		: null;
}
