import { formatDate, formatDateShort, formatMonth } from "@connected-repo/ui-mui/format/date";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import type { Plan, PlanFile, PlanStep, PlanYear } from "@connected-repo/zod-schemas/kosh/statements.zod";
import { DOWNLOAD_GUIDE } from "@frontend/copy/download-guide.copy";
import { HISTORY } from "@frontend/copy/history.copy";
import { listWords, spanWords } from "./statements.utils";

/**
 * "What Kosh still needs" in words: each file to download next — its name,
 * its dates, where the broker's site keeps it and why — and each year's
 * cells in the grid. Unit tested in `plan.utils.test.ts`.
 */

/** Anything needed for true returns is missing (optional files aside). */
export const needsFiles = (plan: Plan): boolean => plan.next.some((step) => !step.optional);

const shiftDay = (day: string, days: number): string => {
	const d = new Date(`${day}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
};

/** 1 Apr to 31 Mar of the next year: a financial year as Console offers it. */
const wholeYear = (s: { from: string; to: string }): number | null =>
	s.from.slice(5) === "04-01" &&
	s.to.slice(5) === "03-31" &&
	Number(s.to.slice(0, 4)) === Number(s.from.slice(0, 4)) + 1
		? Number(s.from.slice(0, 4))
		: null;

/** Where a broker's site keeps one of Kosh's files, as its guide says; null when it has no guide. */
export const whereToFind = (broker: Broker | null, file: PlanFile): string | null =>
	(broker && DOWNLOAD_GUIDE[broker]?.reports.find((report) => report.kind === file)?.where) ?? null;

/** What the broker's site does with dates, said under the list. */
export const datesKeptWords = (broker: Broker | null): string =>
	(broker && DOWNLOAD_GUIDE[broker]?.datesKept) ?? HISTORY.datesKept;

export interface StepWords {
	key: string;
	/** "Ledger · FY 2021-22", "Tradebook · 17 Oct 2026 to 7 Dec 2026" */
	title: string;
	/** The days of a whole year: "1 Apr 2021 to 31 Mar 2022". */
	dates: string | null;
	where: string | null;
	why: string;
	optional: boolean;
}

/** One file to download, in words. `broker` is the account's: "manual" names Kosh's own tables. */
export const stepWords = (step: PlanStep, broker: Broker | null): StepWords => {
	const names = broker === "manual" ? HISTORY.ownLayoutFile : HISTORY.file;
	const year = wholeYear(step);
	const when =
		step.file === "holdings" ? HISTORY.today : year !== null ? HISTORY.financialYear(year) : spanWords(step);
	return {
		key: `${step.file}:${step.from}:${step.to}`,
		title: HISTORY.stepTitle(names[step.file], when),
		dates: year !== null ? spanWords(step) : null,
		where: whereToFind(broker, step.file),
		why: step.why === "since" ? HISTORY.why.since(formatDate(shiftDay(step.from, -1))) : HISTORY.why[step.why],
		optional: step.optional,
	};
};

// ─── The grid ───────────────────────────────────────────────────────────

export interface GridCell {
	/** `in`: nothing to do · `missing`: wants a file · `quiet`: nothing needed, or not known yet. */
	tone: "in" | "missing" | "quiet";
	label: string;
	note: string | null;
}

const IN: GridCell = { tone: "in", label: HISTORY.cell.in, note: null };

export const yearLabel = (year: PlanYear): string => HISTORY.financialYear(year.year);

export const ledgerCell = (year: PlanYear): GridCell => {
	const { state, missing } = year.ledger;
	if (state === "in") return IN;
	if (state === "missing") return { tone: "missing", label: HISTORY.cell.missing, note: null };
	const [only] = missing;
	// One stretch at the end, or at the start: say up to when, or from when, it is in.
	if (missing.length === 1 && only && only.to === year.to)
		return { tone: "missing", label: HISTORY.cell.upTo(formatDateShort(shiftDay(only.from, -1))), note: null };
	if (missing.length === 1 && only && only.from === year.from)
		return { tone: "missing", label: HISTORY.cell.from(formatDateShort(shiftDay(only.to, 1))), note: null };
	return { tone: "missing", label: HISTORY.cell.partly, note: null };
};

export const tradebookCell = (year: PlanYear): GridCell => {
	const { state, months, salesFromTaxPnl } = year.tradebook;
	if (state === "in") return IN;
	if (state === "not_needed") return { tone: "quiet", label: HISTORY.cell.notNeeded, note: null };
	if (state === "unknown") return { tone: "quiet", label: HISTORY.cell.unknown, note: HISTORY.note.unknown };
	const notes = [
		months.length > 0 ? HISTORY.note.months(listWords(months.map((m) => formatMonth(`${m}-01`)))) : null,
		salesFromTaxPnl > 0 ? HISTORY.note.salesFromTaxPnl(salesFromTaxPnl) : null,
	].filter((n): n is string => n !== null);
	return { tone: "missing", label: HISTORY.cell.missing, note: notes.length > 0 ? notes.join(". ") : null };
};

export const taxPnlCell = (year: PlanYear): GridCell =>
	year.taxPnl === "in"
		? IN
		: { tone: "quiet", label: year.taxPnl === "wanted" ? HISTORY.cell.optional : HISTORY.cell.notNeeded, note: null };

/** The Tax P&L column only where some year has F&O, or one is in. */
export const showsTaxPnl = (plan: Plan): boolean => plan.years.some((year) => year.taxPnl !== "not_needed");
