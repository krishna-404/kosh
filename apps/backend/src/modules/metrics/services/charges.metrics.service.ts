import { db } from "@backend/db/db";
import {
	CHARGE_KINDS,
	type ChargeKind,
	type Charges,
} from "@connected-repo/zod-schemas/kosh/charges.zod";
import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import type { ChargePoint } from "./charge_parts.metrics";
import { money } from "./dates.metrics";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { windowFor } from "./window.metrics";

// What the accounts in view paid to trade and to keep a demat account, in a
// period: by kind, by financial year, and by share. Read from each account's
// series, where every charge already says what it was.

type Tally = Map<ChargeKind, { amount: number; worked: boolean }>;

const add = (tally: Tally, c: ChargePoint): void => {
	for (const [kind, amount] of Object.entries(c.parts) as [
		ChargeKind,
		number,
	][]) {
		const before = tally.get(kind) ?? { amount: 0, worked: false };
		// A worked-out split marks only the parts it worked out: what the broker's bill says is exact.
		const workedOut = c.worked && kind !== "dp_charge" && kind !== "amc";
		tally.set(kind, {
			amount: before.amount + amount,
			worked: before.worked || workedOut,
		});
	}
};

const listed = (tally: Tally): Charges["kinds"] =>
	CHARGE_KINDS.flatMap((kind) => {
		const t = tally.get(kind);
		return t && Math.abs(t.amount) >= 0.005
			? [{ kind, amount: money(t.amount), worked: t.worked }]
			: [];
	}).sort((a, b) => Number(b.amount) - Number(a.amount));

/** India's financial year a day falls in: "2024-25" runs from April 2024 to March 2025. */
const financialYear = (date: string): string => {
	const year = Number(date.slice(0, 4));
	const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
	return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

export async function getCharges(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null = null,
): Promise<Charges> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);
	const inWindow = (date: string) => date > w.from && date <= w.to;

	const kinds: Tally = new Map();
	const years = new Map<string, Tally>();
	const byShare = new Map<string, number>();
	let total = 0;
	let unassigned = 0;
	let traded = 0;
	for (const s of selection.series) {
		for (const t of s.trades) if (inWindow(t.date)) traded += t.value;
		for (const c of s.fees) {
			if (!inWindow(c.date)) continue;
			total += c.amount;
			add(kinds, c);
			const fy = financialYear(c.date);
			const tally = years.get(fy) ?? new Map();
			add(tally, c);
			years.set(fy, tally);
			let named = 0;
			for (const [instrumentId, amount] of c.shares) {
				byShare.set(instrumentId, (byShare.get(instrumentId) ?? 0) + amount);
				named += amount;
			}
			unassigned += c.amount - named;
		}
	}

	const shares = [...byShare].filter(([, amount]) => Math.abs(amount) >= 0.005);
	const names = new Map(
		(shares.length > 0
			? await db.instruments
					.where({ id: { in: shares.map(([id]) => id) } })
					.select("id", "symbolCanonical", "name")
			: []
		).map((i) => [i.id, i]),
	);
	return {
		period,
		from: w.from,
		to: w.to,
		total: money(total),
		traded: money(traded),
		kinds: listed(kinds),
		years: [...years]
			.sort(([a], [b]) => b.localeCompare(a))
			.map(([year, tally]) => {
				const list = listed(tally);
				return {
					year,
					total: money(list.reduce((sum, k) => sum + Number(k.amount), 0)),
					kinds: list,
				};
			}),
		shares: shares
			.sort(([, a], [, b]) => b - a)
			.map(([instrumentId, amount]) => ({
				instrumentId,
				symbol: names.get(instrumentId)?.symbolCanonical ?? "",
				name: names.get(instrumentId)?.name ?? "",
				amount: money(amount),
			})),
		unassigned: money(unassigned),
	};
}
