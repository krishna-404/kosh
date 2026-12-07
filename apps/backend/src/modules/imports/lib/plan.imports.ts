import {
	addDays,
	daysBetween,
} from "@backend/modules/metrics/services/dates.metrics";
import type {
	Plan,
	PlanStep,
	PlanYear,
} from "@connected-repo/zod-schemas/kosh/statements.zod";
import {
	clipStretch,
	coversDay,
	financialYear,
	financialYearOf,
	mergeStretches,
	monthOf,
	monthStretch,
	type Stretch,
	subtractStretches,
	touches,
} from "./stretches.imports";

// What an account's statements cover, year by year, and exactly which files
// to download next. Pure: the facts are loaded by `plan.imports.service.ts`.
//
// A stretch counts as covered by a statement when the statement says it was
// downloaded for it (its title) or has lines in it. True returns need every
// day from the account's first: the first ledger line when the account
// started from nothing (or someone said where its opening money came from),
// otherwise the time before it too.

/** The newest file may lag today by this many days before Kosh asks for more. */
const UP_TO_DATE_DAYS = 7;

export interface PlanFacts {
	today: string;
	ledger: {
		/** Stated periods and line spans of the live ledgers. */
		cover: Stretch[];
		firstLine: string | null;
		lastLine: string | null;
		/** The balance before the first line is nil, or someone said where it came from. */
		openingSettled: boolean;
		/** Where the running balance jumps: lines are missing between these days. */
		gaps: { after: string; before: string }[];
	};
	tradebook: {
		/** Stated periods and trade-date spans of the live tradebooks. */
		cover: Stretch[];
		/** Days with a trade from a tradebook. */
		tradeDays: string[];
	};
	/** Days the ledger shows shares being paid for (equity settlements). */
	settlements: string[];
	/** Days the ledger shows F&O money. */
	fnoDays: string[];
	/** Periods of the live Tax P&Ls. */
	taxPnl: Stretch[];
	/** Days of sales counted from a Tax P&L because no tradebook covers them. */
	taxPnlSales: string[];
	/** Other days something is known for (a holdings statement), to place the first year with no ledger. */
	otherDays: string[];
	hasHoldings: boolean;
}

const earliest = (days: (string | null | undefined)[]): string | null =>
	days.filter((d): d is string => !!d).sort()[0] ?? null;

/** A balance jump as the days missing between the two lines (the two days themselves when they touch). */
const gapStretch = (gap: { after: string; before: string }): Stretch => {
	const from = addDays(gap.after, 1);
	const to = addDays(gap.before, -1);
	return from <= to ? { from, to } : { from: gap.after, to: gap.before };
};

/** The account's first day, as far as the ledger says: null when nothing at all is in. */
function firstDay(f: PlanFacts, ledgerCover: Stretch[]): string | null {
	const ledgerStart = earliest([ledgerCover[0]?.from, f.ledger.firstLine]);
	if (ledgerStart) {
		if (f.ledger.openingSettled) return ledgerStart;
		// Money was already in: the time before is needed — the rest of that
		// year, or the year before when the ledger starts on its first day.
		const year = financialYearOf(ledgerStart);
		const start = financialYear(year).from;
		return ledgerStart === start ? financialYear(year - 1).from : start;
	}
	const any = earliest([
		f.tradebook.cover[0]?.from,
		...f.tradebook.tradeDays,
		...f.taxPnl.map((s) => s.from),
		...f.otherDays,
	]);
	return any ? financialYear(financialYearOf(any)).from : null;
}

/** The newest file reaching close enough to today: the last few days are not asked for. */
const dropRecentTail = (missing: Stretch[], today: string): Stretch[] =>
	missing.filter(
		(s) => !(s.to === today && daysBetween(s.from, today) < UP_TO_DATE_DAYS),
	);

/**
 * What the ledger covers: the stated periods, and every day from its first
 * line to its last except where the balance jumps — a line whose balance
 * follows from the one before proves nothing was left out between them,
 * whichever files they came from.
 */
function ledgerCoverOf(f: PlanFacts, gaps: Stretch[]): Stretch[] {
	const { firstLine, lastLine } = f.ledger;
	const lines =
		firstLine && lastLine
			? subtractStretches({ from: firstLine, to: lastLine }, gaps)
			: [];
	return mergeStretches([...f.ledger.cover, ...lines]);
}

export function planHistory(f: PlanFacts): Plan {
	const { today } = f;
	const gaps = f.ledger.gaps.map(gapStretch);
	const ledgerCover = ledgerCoverOf(f, gaps);
	// A jump inside days a file says it covers: that file is short of lines.
	const shortFiles = gaps.filter(
		(g) => subtractStretches(g, ledgerCover).length === 0,
	);
	const tradeCover = mergeStretches(f.tradebook.cover);
	const taxPnlCover = mergeStretches(f.taxPnl);
	const ledgerTo = ledgerCover[ledgerCover.length - 1]?.to ?? null;
	const tradebookTo = tradeCover[tradeCover.length - 1]?.to ?? null;
	const first = firstDay(f, ledgerCover);
	if (!first || first > today)
		return { years: [], next: [], ledgerTo, tradebookTo };

	const ledgerStart = earliest([ledgerCover[0]?.from, f.ledger.firstLine]);
	const tradeMonths = new Set(f.tradebook.tradeDays.map(monthOf));
	// A settlement pays for the trading day before it (two before, until 2023).
	const tradedOn = (settlement: string) => addDays(settlement, -1);
	const paidFor = (settlement: string) =>
		coversDay(tradeCover, tradedOn(settlement)) ||
		tradeMonths.has(monthOf(settlement)) ||
		tradeMonths.has(monthOf(addDays(settlement, -3)));

	const years: PlanYear[] = [];
	const next: PlanStep[] = [];
	for (
		let year = financialYearOf(first);
		year <= financialYearOf(today);
		year++
	) {
		const fy = financialYear(year);
		const span: Stretch = {
			from: fy.from > first ? fy.from : first,
			to: fy.to < today ? fy.to : today,
		};

		const ledgerMissing = dropRecentTail(
			mergeStretches([
				...subtractStretches(span, ledgerCover),
				...shortFiles
					.map((g) => clipStretch(g, span))
					.filter((g): g is Stretch => g !== null),
			]),
			today,
		);
		const ledgerState: PlanYear["ledger"]["state"] =
			ledgerMissing.length === 0
				? "in"
				: ledgerMissing.length === 1 &&
						ledgerMissing[0]?.from === span.from &&
						ledgerMissing[0]?.to === span.to
					? "missing"
					: "partly";
		for (const s of ledgerMissing)
			next.push({
				file: "ledger",
				...s,
				why:
					ledgerTo && s.from > ledgerTo && s.to === today
						? "since"
						: ledgerStart && s.to < ledgerStart && !f.ledger.openingSettled
							? "before"
							: ledgerState === "missing"
								? "missing"
								: "partly",
				optional: false,
			});

		const settled = f.settlements.filter(
			(d) => financialYearOf(tradedOn(d)) === year,
		);
		const months = [
			...new Set(
				settled
					.filter((d) => !paidFor(d))
					.map(tradedOn)
					.map(monthOf),
			),
		].sort();
		const tradesLeft = dropRecentTail(
			subtractStretches(span, tradeCover),
			today,
		);
		const tradebookState: PlanYear["tradebook"]["state"] =
			months.length > 0
				? "missing"
				: tradesLeft.length === 0
					? "in"
					: ledgerState !== "in"
						? "unknown"
						: settled.length === 0 && !touches(tradeCover, span)
							? "not_needed"
							: "in";
		const firstMonth = months[0];
		const lastMonth = months[months.length - 1];
		if (firstMonth && lastMonth) {
			const wanted =
				clipStretch(
					{
						from: monthStretch(firstMonth).from,
						to: monthStretch(lastMonth).to,
					},
					span,
				) ?? span;
			// No tradebook at all this year: the whole year, as Console offers it.
			const left = touches(tradeCover, span)
				? subtractStretches(wanted, tradeCover)
				: [span];
			const hull =
				left.length > 0
					? {
							from: (left[0] as Stretch).from,
							to: (left[left.length - 1] as Stretch).to,
						}
					: wanted;
			next.push({
				file: "tradebook",
				...hull,
				why: touches(tradeCover, span) ? "partly" : "missing",
				optional: false,
			});
		}

		const taxPnl: PlanYear["taxPnl"] = touches(taxPnlCover, span)
			? "in"
			: f.fnoDays.some((d) => d >= span.from && d <= span.to)
				? "wanted"
				: "not_needed";
		if (taxPnl === "wanted")
			next.push({ file: "tax_pnl", ...span, why: "fno", optional: true });

		years.push({
			year,
			...span,
			ledger: { state: ledgerState, missing: ledgerMissing },
			tradebook: {
				state: tradebookState,
				months,
				salesFromTaxPnl: f.taxPnlSales.filter(
					(d) => d >= span.from && d <= span.to,
				).length,
			},
			taxPnl,
		});
	}

	// Bring it up to date: when the ledger stops short of today, the trades
	// since the newest tradebook are wanted too.
	const ledgerBehind = next.some(
		(s) => s.file === "ledger" && s.why === "since",
	);
	if (
		ledgerBehind &&
		tradebookTo &&
		daysBetween(tradebookTo, today) >= UP_TO_DATE_DAYS
	)
		next.push({
			file: "tradebook",
			from: addDays(tradebookTo, 1),
			to: today,
			why: "since",
			optional: false,
		});
	if (!f.hasHoldings && (ledgerCover.length > 0 || tradeCover.length > 0))
		next.push({
			file: "holdings",
			from: today,
			to: today,
			why: "holdings",
			optional: true,
		});

	return { years, next: ordered(next), ledgerTo, tradebookTo };
}

const FILE_ORDER: Record<PlanStep["file"], number> = {
	ledger: 0,
	tradebook: 1,
	tax_pnl: 2,
	holdings: 3,
};

/** Needed first, then optional; by file, oldest first; one file's touching stretches as one. */
function ordered(steps: PlanStep[]): PlanStep[] {
	const sorted = [...steps].sort(
		(a, b) =>
			Number(a.optional) - Number(b.optional) ||
			FILE_ORDER[a.file] - FILE_ORDER[b.file] ||
			a.from.localeCompare(b.from),
	);
	const out: PlanStep[] = [];
	for (const s of sorted) {
		const last = out[out.length - 1];
		// A tradebook year asked for and the stretch since: one download.
		if (
			last &&
			last.file === s.file &&
			last.file === "tradebook" &&
			s.from <= addDays(last.to, 1)
		) {
			if (s.to > last.to) last.to = s.to;
			continue;
		}
		out.push({ ...s });
	}
	return out;
}

/** Nothing needed for true returns is missing, from the first day to today. */
export const planIsComplete = (plan: Plan, hasLedger: boolean): boolean =>
	hasLedger && plan.next.every((s) => s.optional);
