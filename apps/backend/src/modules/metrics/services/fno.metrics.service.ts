import { db } from "@backend/db/db";
import type { ChargeType } from "@connected-repo/zod-schemas/enums.zod";
import type { Fno } from "@connected-repo/zod-schemas/kosh/fno.zod";
import type {
	DateRange,
	Period,
	Scope,
} from "@connected-repo/zod-schemas/kosh/money.zod";
import { addDays, money } from "./dates.metrics";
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

/** The first and last day of a financial year: "2024-25" → 1 Apr 2024, 31 Mar 2025. */
const yearBounds = (year: string): { start: string; end: string } => {
	const start = Number(year.slice(0, 4));
	return { start: `${start}-04-01`, end: `${start + 1}-03-31` };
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
	const inWindow = (date: string): boolean => date > w.from && date <= w.to;
	// A year's days inside the window, and the whole year's net (which the
	// year's tax report is checked against, since it has no days).
	const byYear = new Map<
		string,
		{ net: number; days: Set<string>; accounts: Set<string> }
	>();
	const yearNet = new Map<string, number>();
	const byAccount = new Map<string, number>();
	let net = 0;
	let netAllTime = 0;
	for (const d of days) {
		const fy = financialYear(d.date);
		netAllTime += d.amount;
		yearNet.set(fy, (yearNet.get(fy) ?? 0) + d.amount);
		byAccount.set(d.accountId, (byAccount.get(d.accountId) ?? 0) + d.amount);
		if (!inWindow(d.date)) continue;
		net += d.amount;
		const year = byYear.get(fy) ?? {
			net: 0,
			days: new Set<string>(),
			accounts: new Set<string>(),
		};
		year.net += d.amount;
		year.accounts.add(d.accountId);
		year.days.add(d.date);
		byYear.set(fy, year);
	}
	/** The window and the year share a day. */
	const touches = (fy: string): boolean => {
		const { start, end } = yearBounds(fy);
		return start <= w.to && end > w.from;
	};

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
		(l) =>
			chosen.get(`${l.accountId}:${l.periodFrom}`) === l.batchId &&
			touches(financialYear(l.periodFrom)),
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
	// The window starts inside a year after the selection's own first day (a
	// window reaching back to that day leaves nothing out), or (days picked)
	// ends inside one.
	const firstCounted = addDays(w.from, 1);
	const partFrom = (fy: string): string | null =>
		w.from >= yearBounds(fy).start &&
		selection.start !== null &&
		firstCounted > selection.start
			? firstCounted
			: null;
	const partTo = (fy: string): string | null =>
		range !== null && w.to < yearBounds(fy).end ? w.to : null;
	const reportYears = [...detail.keys()].sort();
	const firstReport = reportYears[0];
	const lastReport = reportYears[reportYears.length - 1];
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
			return {
				year,
				net: money(ledger?.net ?? 0),
				days: ledger?.days.size ?? 0,
				partFrom: partFrom(year),
				partTo: partTo(year),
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
								Math.abs(
									d.options + d.futures - d.charges - (yearNet.get(year) ?? 0),
								) < 1,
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
		reports:
			firstReport !== undefined && lastReport !== undefined
				? {
						first: firstReport,
						last: lastReport,
						whole: reportYears.every(
							(y) => partFrom(y) === null && partTo(y) === null,
						),
					}
				: null,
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
