/**
 * The same trades, arriving through a second export.
 *
 * A broker's trade id is the first test of "already in". But one trade can
 * come in under two ids: a Dhan account synced from Dhan's API and also given
 * a file in Kosh's own layout, a broker that reports per order in one export
 * and per fill in another, or a re-download whose ids changed. Then the ids
 * say "new" and the trade would count twice.
 *
 * So, for each day, share and side, the fills a file brings under new ids are
 * set against the fills already in under ids the file does not carry (they
 * came from elsewhere). Statements cover whole days, so:
 *
 * - the same total quantity at the same money (to ₹1, or 0.1% for an average
 *   price rounded by the broker) is the same trades, seen twice: all of them
 *   are already in;
 * - otherwise each fill already in matches at most one new fill with the
 *   same quantity and price, and only those are already in; the rest are new.
 *
 * Two genuinely different trades of one share, on one day, on one side, with
 * the same quantity and price, entered through two different exports, would
 * be taken for one. That is the price of never counting a trade twice; the
 * preview names every line it takes for one already in.
 */

export interface Fill {
	id: string;
	/** YYYY-MM-DD */
	date: string;
	isin: string | null;
	symbol: string;
	side: "buy" | "sell";
	quantity: string;
	price: string;
}

const keyOf = (f: Fill): string =>
	`${f.date}|${f.isin ?? `symbol:${f.symbol.trim().toUpperCase()}`}|${f.side}`;

const group = (fills: Fill[]): Map<string, Fill[]> => {
	const out = new Map<string, Fill[]>();
	for (const f of fills) {
		const key = keyOf(f);
		const list = out.get(key);
		if (list) list.push(f);
		else out.set(key, [f]);
	}
	return out;
};

const quantity = (fills: Fill[]): number => fills.reduce((sum, f) => sum + Number(f.quantity), 0);
const money = (fills: Fill[]): number =>
	fills.reduce((sum, f) => sum + Number(f.quantity) * Number(f.price), 0);

const sameQuantity = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const sameMoney = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.001);
const samePrice = (a: string, b: string): boolean => Math.abs(Number(a) - Number(b)) < 0.005;

/**
 * The ids of a file's fills that are trades already in under other ids.
 * `incoming` is every fill of the file; `existing`, the live fills of the
 * account on the days the file covers. Fills whose own id is already in are
 * not returned: they are duplicates by id.
 */
export function sameTradesElsewhere(incoming: Fill[], existing: Fill[]): Set<string> {
	const incomingIds = new Set(incoming.map((f) => f.id));
	const existingIds = new Set(existing.map((f) => f.id));
	// A fill already in under an id this file also carries is this export's own.
	const elsewhere = group(existing.filter((f) => !incomingIds.has(f.id)));
	const found = new Set<string>();
	for (const [key, fresh] of group(incoming.filter((f) => !existingIds.has(f.id)))) {
		const before = elsewhere.get(key);
		if (!before || before.length === 0) continue;
		if (sameQuantity(quantity(fresh), quantity(before)) && sameMoney(money(fresh), money(before))) {
			for (const f of fresh) found.add(f.id);
			continue;
		}
		const unmatched = [...before];
		for (const f of fresh) {
			const at = unmatched.findIndex(
				(b) => sameQuantity(Number(b.quantity), Number(f.quantity)) && samePrice(b.price, f.price),
			);
			if (at === -1) continue;
			unmatched.splice(at, 1);
			found.add(f.id);
		}
	}
	return found;
}
