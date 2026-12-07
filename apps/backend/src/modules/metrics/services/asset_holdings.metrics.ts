import {
	type CloseSeries,
	closeOn,
	closeOnOrAfter,
} from "@backend/modules/market-data/services/prices.market.service";
import type { Flow } from "@connected-repo/finance-math/flows";
import type { AssetKind } from "@connected-repo/zod-schemas/kosh/assets.zod";
import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";
import { money } from "./dates.metrics";
import { rate } from "./rate.metrics";
import type { Selection } from "./selection.metrics.service";

// Each hand-entered asset in the selection as one line of Holdings, beside
// the shares: its value from what was entered, its return on the money put in
// and taken out, and the same money in the person's baseline.

const CLASS_OF: Record<AssetKind, Holding["assetClass"]> = {
	bond: "bonds",
	gold_bond: "gold",
	fixed_deposit: "deposits",
	property: "property",
	other: "other",
};

export function assetHoldings(
	selection: Selection,
	labels: Map<
		string,
		{ label: string; broker: Holding["heldIn"][number]["broker"] }
	>,
	baselineCloses: CloseSeries | undefined,
): Holding[] {
	const today = selection.today;
	const indexNow = closeOn(baselineCloses, today);
	const out: Holding[] = [];
	for (const s of selection.series) {
		if (!s.asset || s.start === null) continue;
		const value = s.total[s.total.length - 1] ?? 0;
		let putIn = 0;
		let back = 0;
		let units = 0;
		const flows: Flow[] = [];
		for (const f of s.flows) {
			// + into the asset is money the person paid; − is money that came back to them.
			if (f.amount > 0) putIn += f.amount;
			else back -= f.amount;
			flows.push({ date: f.date, amount: -f.amount });
			const index = closeOnOrAfter(baselineCloses, f.date);
			if (index) units += f.amount / index;
		}
		const closeOut = (terminal: number): Flow[] => [
			...flows,
			{ date: today, amount: terminal },
		];
		// Before any value is entered it is worth what went in: that says nothing about a return.
		const valued = s.asset.valuedOn !== null;
		const benchmarkValue =
			!valued || indexNow === null || !baselineCloses ? null : units * indexNow;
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
			invested: money(putIn),
			gain: money(value + back - putIn),
			xirr: valued ? rate(closeOut(value)) : null,
			benchmarkXirr:
				benchmarkValue === null ? null : rate(closeOut(benchmarkValue)),
			benchmarkValue: benchmarkValue === null ? null : money(benchmarkValue),
			effect: benchmarkValue === null ? null : money(value - benchmarkValue),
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
