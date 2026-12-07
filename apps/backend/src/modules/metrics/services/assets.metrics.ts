import { db } from "@backend/db/db";
import type { AssetKind } from "@connected-repo/zod-schemas/kosh/assets.zod";
import { dayRange } from "./dates.metrics";
import type {
	AccountSeries,
	DatedAmount,
	ExternalFlow,
} from "./series.types.metrics";

// The day-by-day series of something no broker reports, from what the person
// entered. Its value on a day is the newest value entered on or before it,
// moved by the money put in or taken out since (put in ₹1L the day after
// valuing it at ₹5L and it is worth ₹6L, until the next value says
// otherwise). Before the first value entered, it is worth what was put in
// less what was taken out. Income paid out (interest, rent) leaves the value
// as it is: it is money the asset handed back, like a dividend.

interface Entry {
	id: string;
	kind: "in" | "out" | "income" | "value";
	date: string;
	amount: number;
}

/** The value at the end of each day in `dates`, from entries sorted by date (oldest first). */
export function assetValues(dates: string[], entries: Entry[]): Float64Array {
	const values = new Float64Array(dates.length);
	let base = 0;
	let since = 0;
	let next = 0;
	for (let i = 0; i < dates.length; i++) {
		const day = dates[i] as string;
		// The day's money moves first; a value entered that day already counts them.
		let valued: number | null = null;
		while (next < entries.length && (entries[next] as Entry).date <= day) {
			const e = entries[next] as Entry;
			if (e.kind === "in") since += e.amount;
			else if (e.kind === "out") since -= e.amount;
			else if (e.kind === "value") valued = e.amount;
			next++;
		}
		if (valued !== null) {
			base = valued;
			since = 0;
		}
		values[i] = Math.max(0, base + since);
	}
	return values;
}

export async function buildAssetSeries(
	accountId: string,
	kind: AssetKind,
	today: string,
): Promise<AccountSeries> {
	const rows = await db.assetEntries
		.where({ accountId, entryDate: { lte: today } })
		.order({ entryDate: "ASC", createdAt: "ASC" })
		.select("id", "kind", "entryDate", "amount");
	const entries: Entry[] = rows.map((r) => ({
		id: r.id,
		kind: r.kind,
		date: r.entryDate,
		amount: Number(r.amount),
	}));
	const start = entries[0]?.date ?? null;
	const dates = start ? dayRange(start, today) : [];
	const total = assetValues(dates, entries);

	const flows: ExternalFlow[] = [];
	const interest: DatedAmount[] = [];
	for (const e of entries) {
		if (e.kind === "in")
			flows.push({ id: e.id, date: e.date, amount: e.amount, what: "deposit" });
		else if (e.kind === "out")
			flows.push({
				id: e.id,
				date: e.date,
				amount: -e.amount,
				what: "withdrawal",
			});
		else if (e.kind === "income") {
			flows.push({ id: e.id, date: e.date, amount: -e.amount, what: "income" });
			interest.push({ date: e.date, amount: e.amount });
		}
	}

	return {
		accountId,
		start,
		dates,
		securities: total,
		commodity: new Float64Array(dates.length),
		commodityIds: new Set(),
		cash: new Float64Array(dates.length),
		total,
		oldPrice: new Uint8Array(dates.length),
		flows,
		basis: start ? "ledger" : "none",
		trades: [],
		fees: [],
		interest,
		fno: [],
		dividends: [],
		managerFees: [],
		quantities: new Map(),
		events: [],
		unpriced: [],
		pricesAsOf: null,
		asset: {
			kind,
			valuedOn: entries.filter((e) => e.kind === "value").at(-1)?.date ?? null,
		},
	};
}
