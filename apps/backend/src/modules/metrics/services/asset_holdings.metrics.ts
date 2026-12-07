import type { CloseSeries } from "@backend/modules/market-data/services/prices.market.service";
import type { AssetKind } from "@connected-repo/zod-schemas/kosh/assets.zod";
import type {
	FiguresWindow,
	Holding,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { daysBetween, money } from "./dates.metrics";
import { type ScriptMoney, windowFigures } from "./script_window.metrics";
import type { Selection } from "./selection.metrics.service";
import type { AccountSeries } from "./series.types.metrics";
import type { Window } from "./window.metrics";

// Each hand-entered asset in the selection as one line of Holdings, beside
// the shares: its value from what was entered, its return over the header's
// window on the money put in and taken out, and the same money in the
// person's baseline.

const CLASS_OF: Record<AssetKind, Holding["assetClass"]> = {
	bond: "bonds",
	gold_bond: "gold",
	fixed_deposit: "deposits",
	property: "property",
	other: "other",
};

/** The asset's value at the end of `date` (nothing before it starts). */
const worthOn = (s: AccountSeries, date: string): number => {
	if (s.start === null || date < s.start) return 0;
	const i = Math.min(daysBetween(s.start, date), s.total.length - 1);
	return s.total[i] ?? 0;
};

export function assetHoldings(
	selection: Selection,
	labels: Map<
		string,
		{ label: string; broker: Holding["heldIn"][number]["broker"] }
	>,
	baselineCloses: CloseSeries | undefined,
	w: Window,
	described: FiguresWindow,
): Holding[] {
	const out: Holding[] = [];
	for (const s of selection.series) {
		if (!s.asset || s.start === null) continue;
		const value = s.total[s.total.length - 1] ?? 0;
		let back = 0;
		const m: ScriptMoney = {
			opening: worthOn(s, w.from),
			flows: [],
			closing: w.to < selection.today ? worthOn(s, w.to) : value,
			bought: 0,
			sold: 0,
			received: 0,
			capitalBack: 0,
		};
		for (const f of s.flows) {
			// + into the asset is money the person paid; − is money that came back to them.
			if (f.amount < 0) back -= f.amount;
			if (f.date <= w.from || f.date > w.to) continue;
			if (f.amount > 0) m.bought += f.amount;
			else m.sold -= f.amount;
			m.flows.push({ date: f.date, amount: f.amount });
		}
		const label = labels.get(s.accountId)?.label ?? "An asset";
		out.push({
			instrumentId: `asset:${s.accountId}`,
			symbol: label,
			name: label,
			isin: null,
			assetClass: CLASS_OF[s.asset.kind],
			quantity: "1",
			price: null,
			// Not a market price: its date is `asset.valuedOn`, and it never moves `pricesAsOf`.
			priceDate: null,
			value: money(value),
			weight: 0,
			// Before any value is entered it is worth what went in: that says nothing about a return.
			...windowFigures(
				m,
				w,
				described,
				baselineCloses,
				s.asset.valuedOn !== null,
			),
			heldIn: [
				{
					accountId: s.accountId,
					label,
					broker: "manual",
					quantity: "1",
					value: money(value),
					since: s.start,
				},
			],
			sold: value <= 0 && back > 0,
			asset: {
				accountId: s.accountId,
				kind: s.asset.kind,
				valuedOn: s.asset.valuedOn,
			},
		});
	}
	return out;
}
