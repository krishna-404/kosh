// NSE's notices of a scheme — a merger, an amalgamation — read for the one
// thing that says a share is being swapped for another company's, and when.
// Pure.
//
// Three notices say it, each in NSE's announcements:
//   · the old company's record date "for the purpose of Merger/HiveOff";
//   · the exchange suspending the old share's trading "on account of Scheme
//     of Amalgamation";
//   · the new company's "allotment … pursuant to Scheme of Arrangement".
// Board meetings, approvals and the scheme's filing come months earlier and
// say nothing about when holdings change; they are not read.

/** One announcement, as NSE lists it. */
export interface Filing {
	/** When it was filed, YYYY-MM-DD. */
	date: string;
	/** NSE's subject: "Record Date", "Suspension of Trading", "Allotment of Securities"… */
	subject: string;
	text: string;
}

export interface SchemeNotice {
	kind: "record_date" | "suspension" | "allotment";
	/** The day it names — the record date, the first day without trading — else the day it was filed. */
	on: string;
	filed: string;
	text: string;
}

const SCHEME = /amalgamation|merger|scheme of arrangement|composite scheme|hive ?off/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const iso = (year: string, month: number, day: string): string | null => {
	if (month < 1 || month > 12) return null;
	const date = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
	// 31 Feb would roll into March: only a date that reads back the same is one.
	const ms = Date.parse(`${date}T00:00:00Z`);
	return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(date) ? date : null;
};
const monthOf = (word: string): number => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;

/** Every date written in the text, in the order written: "13-Jul-2023", "July 13, 2023", "13/07/2023". */
export function datesIn(text: string): string[] {
	const found: { at: number; date: string }[] = [];
	const patterns: [RegExp, (m: RegExpExecArray) => string | null][] = [
		[
			/\b(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/,]+(\d{4})\b/g,
			(m) => iso(m[3] as string, monthOf(m[2] as string), m[1] as string),
		],
		[
			/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g,
			(m) => iso(m[3] as string, monthOf(m[1] as string), m[2] as string),
		],
		[
			/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g,
			(m) => iso(m[3] as string, Number(m[2]), m[1] as string),
		],
	];
	for (const [pattern, read] of patterns)
		for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
			const date = read(m);
			if (date) found.push({ at: m.index, date });
		}
	return found.sort((a, b) => a.at - b.at).map((f) => f.date);
}

/** What a filing says about a scheme, if it is one of the three notices. */
export function readSchemeNotice(filing: Filing): SchemeNotice | null {
	const subject = filing.subject.toLowerCase();
	const text = filing.text;
	if (!SCHEME.test(`${filing.subject} ${text}`)) return null;
	const notice = (kind: SchemeNotice["kind"], on: string | undefined) => ({
		kind,
		on: on ?? filing.date,
		filed: filing.date,
		text,
	});
	if (
		subject.includes("record date") &&
		/purpose of[^.]*?(merger|amalgamation|scheme|hive ?off)/i.test(text)
	) {
		// "… for the purpose of Merger/HiveOff is 13-Jul-2023."
		const after = text.slice(Math.max(0, text.search(/\bis\b/i)));
		return notice("record_date", datesIn(after)[0] ?? datesIn(text)[0]);
	}
	if (subject.includes("suspension") && /suspend/i.test(text)) {
		// "… suspended w.e.f. July 13, 2023 (i.e., closing hours of trading on July 12, 2023)"
		const from = text.search(/w\.?\s?e\.?\s?f\.?/i);
		return notice("suspension", datesIn(from === -1 ? text : text.slice(from))[0]);
	}
	if (/allot/i.test(`${subject} ${text}`) && /pursuant to/i.test(text))
		return notice("allotment", undefined);
	return null;
}

const daysFrom = (from: string, to: string): number =>
	(Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** Words that do not tell one company from another. */
const COMMON = new Set([
	"the",
	"of",
	"and",
	"ltd",
	"limited",
	"co",
	"company",
	"corp",
	"corporation",
	"india",
	"inds",
	"industries",
]);
const words = (text: string): string[] =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.split(" ")
		.filter((w) => w.length > 1 && !COMMON.has(w));

/**
 * Whether the text names the company: every telling word of its name begins
 * a word of the text — the exchange's short "Dr. Agarwal's Eye Hosp L" is
 * named by "Dr. Agarwal s Eye Hospital Limited".
 */
export function namesCompany(text: string, name: string): boolean {
	const wanted = words(name);
	const said = words(text);
	return wanted.length > 0 && wanted.every((w) => said.some((t) => t.startsWith(w)));
}

const RANK: Record<SchemeNotice["kind"], number> = {
	record_date: 0,
	suspension: 1,
	allotment: 2,
};

/** The most telling notice that fits, nearest the last trade first. */
function best(
	filings: readonly Filing[],
	lastTrade: string,
	fits: (notice: SchemeNotice, days: number) => boolean,
): SchemeNotice | null {
	const found: { notice: SchemeNotice; days: number }[] = [];
	for (const filing of filings) {
		const notice = readSchemeNotice(filing);
		if (!notice) continue;
		const days = daysFrom(lastTrade, notice.on);
		if (fits(notice, days)) found.push({ notice, days });
	}
	found.sort(
		(a, b) => RANK[a.notice.kind] - RANK[b.notice.kind] || Math.abs(a.days) - Math.abs(b.days),
	);
	return found[0]?.notice ?? null;
}

/**
 * The old company's own notice that ties a scheme to the day its share
 * stopped trading: its record date, or its suspension, within days of it.
 */
export const oldCompanyNotice = (
	filings: readonly Filing[],
	lastTrade: string,
): SchemeNotice | null =>
	best(
		filings,
		lastTrade,
		(notice, days) => notice.kind !== "allotment" && days >= -3 && days <= 10,
	);

/**
 * The new company's notice of the same scheme: its record date for the
 * scheme within days of the old share's last trade, or its allotment in the
 * weeks after — naming the old company, since a company may absorb several.
 */
export const newCompanyNotice = (
	filings: readonly Filing[],
	lastTrade: string,
	oldName: string,
): SchemeNotice | null =>
	best(
		filings,
		lastTrade,
		(notice, days) =>
			namesCompany(notice.text, oldName) &&
			((notice.kind === "record_date" && days >= -3 && days <= 10) ||
				(notice.kind === "allotment" && days >= -3 && days <= 45)),
	);
