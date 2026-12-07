import { db } from "@backend/db/db";
import type { ChargeType } from "@connected-repo/zod-schemas/enums.zod";
import type { Fno } from "@connected-repo/zod-schemas/kosh/fno.zod";
import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { money } from "./dates.metrics";
import { loadSelection, resolveScope } from "./selection.metrics.service";
import { windowFor } from "./window.metrics";

// F&O for any selection of accounts, kept apart from shares. The money is
// the ledger's F&O lines (in each account's series as `fno`); a tax report,
// where one is in for the year, says what made it up. No percentage: an F&O
// account's money is margin, not an amount invested, so a rate on it would
// mean nothing. Shares and F&O are added together only on the screen, and
// only when the person asks for it.

/** "2024-25" for any day from 1 April 2024 to 31 March 2025. */
const financialYear = (date: string): string => {
	const year = Number(date.slice(0, 4));
	const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
	return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

/** Brokers whose F&O tax report Kosh reads (Zerodha's Tax P&L). */
const TAX_REPORT_BROKERS: ReadonlySet<string> = new Set(["zerodha"]);

interface YearDetail {
	to: string;
	options: number;
	futures: number;
	charges: number;
}

export async function getFno(
	scopeInput: Scope,
	period: Period,
	range: DateRange | null = null,
): Promise<Fno> {
	const scope = await resolveScope(scopeInput);
	const selection = await loadSelection(scope.accountIds);
	const w = windowFor(selection, period, range);

	// ── The money, from the ledger ────────────────────────────────────────
	const days = selection.series.flatMap((s) =>
		s.fno.map((f) => ({ ...f, accountId: s.accountId })),
	);
	days.sort((a, b) => a.date.localeCompare(b.date));
	const byYear = new Map<
		string,
		{ net: number; days: Set<string>; accounts: Set<string> }
	>();
	const byAccount = new Map<string, number>();
	let net = 0;
	let netAllTime = 0;
	for (const d of days) {
		netAllTime += d.amount;
		if (d.date > w.from && d.date <= w.to) net += d.amount;
		byAccount.set(d.accountId, (byAccount.get(d.accountId) ?? 0) + d.amount);
		const year = byYear.get(financialYear(d.date)) ?? {
			net: 0,
			days: new Set<string>(),
			accounts: new Set<string>(),
		};
		year.net += d.amount;
		year.accounts.add(d.accountId);
		year.days.add(d.date);
		byYear.set(financialYear(d.date), year);
	}

	// ── What made it up, from the tax reports ─────────────────────────────
	// Per account and year, the report that reaches furthest is read; an
	// earlier one for the same year (three quarters of it) is left aside.
	const lines =
		scope.accountIds.length === 0
			? []
			: await db.rawFnoResults
					.where({ accountId: { in: scope.accountIds }, isLive: true })
					.order({ periodTo: "DESC", createdAt: "DESC" })
					.select(
						"accountId",
						"batchId",
						"periodFrom",
						"periodTo",
						"section",
						"symbol",
						"underlying",
						"amount",
					);
	const chosen = new Map<string, string>();
	for (const l of lines) {
		const key = `${l.accountId}:${l.periodFrom}`;
		if (!chosen.has(key)) chosen.set(key, l.batchId);
	}
	const read = lines.filter(
		(l) => chosen.get(`${l.accountId}:${l.periodFrom}`) === l.batchId,
	);

	const detail = new Map<string, YearDetail>();
	const underlyings = new Map<string, { amount: number; contracts: number }>();
	const charges = new Map<ChargeType, number>();
	for (const l of read) {
		const year = financialYear(l.periodFrom);
		const d = detail.get(year) ?? {
			to: l.periodTo,
			options: 0,
			futures: 0,
			charges: 0,
		};
		if (l.periodTo > d.to) d.to = l.periodTo;
		const amount = Number(l.amount);
		if (l.section === "charge") {
			d.charges += amount;
			const kind = l.symbol as ChargeType;
			charges.set(kind, (charges.get(kind) ?? 0) + amount);
		} else {
			if (l.section === "option") d.options += amount;
			else d.futures += amount;
			const name = l.underlying ?? "Other";
			const u = underlyings.get(name) ?? { amount: 0, contracts: 0 };
			u.amount += amount;
			u.contracts += 1;
			underlyings.set(name, u);
		}
		detail.set(year, d);
	}

	const years = [...new Set([...byYear.keys(), ...detail.keys()])]
		.sort()
		.reverse();
	const named =
		byAccount.size === 0
			? []
			: await db.brokerAccounts
					.where({ id: { in: [...byAccount.keys()] } })
					.select("id", "label", "broker");
	const labels = new Map(named.map((a) => [a.id, a.label]));
	const reports = new Set(
		named.filter((a) => TAX_REPORT_BROKERS.has(a.broker)).map((a) => a.id),
	);

	return {
		scope: { label: scope.label, accounts: scope.accountIds.length },
		any: days.length > 0 || read.length > 0,
		window: { from: w.from, to: w.to },
		net: money(net),
		netAllTime: money(netAllTime),
		first: days[0]?.date ?? null,
		last: days[days.length - 1]?.date ?? null,
		years: years.map((year) => {
			const ledger = byYear.get(year);
			const d = detail.get(year);
			const ledgerNet = ledger?.net ?? 0;
			return {
				year,
				net: money(ledgerNet),
				days: ledger?.days.size ?? 0,
				reportable:
					d !== undefined ||
					[...(ledger?.accounts ?? [])].some((id) => reports.has(id)),
				detail: d
					? {
							to: d.to,
							options: money(d.options),
							futures: money(d.futures),
							charges: money(d.charges),
							agrees:
								Math.abs(d.options + d.futures - d.charges - ledgerNet) < 1,
						}
					: null,
			};
		}),
		underlyings: [...underlyings]
			.map(([name, u]) => ({
				name,
				amount: money(u.amount),
				contracts: u.contracts,
			}))
			.sort((a, b) => Number(b.amount) - Number(a.amount)),
		charges: [...charges]
			.filter(([, amount]) => Math.abs(amount) >= 0.005)
			.map(([kind, amount]) => ({ kind, amount: money(amount) }))
			.sort((a, b) => Number(b.amount) - Number(a.amount)),
		// Only the years a report could fill: one at a broker that has none can't be asked for.
		yearsWithoutDetail: [...byYear]
			.filter(
				([y, year]) =>
					!detail.has(y) && [...year.accounts].some((id) => reports.has(id)),
			)
			.map(([y]) => y)
			.sort(),
		accounts: [...byAccount].map(([id, amount]) => ({
			id,
			label: labels.get(id) ?? "",
			net: money(amount),
		})),
	};
}
