import { formatDate } from "@connected-repo/ui-mui/format/date";
import { formatMoney, groupIndian } from "@connected-repo/ui-mui/format/money";
import type { Dividend } from "@connected-repo/zod-schemas/kosh/income.zod";
import { DIVIDENDS as D } from "@frontend/copy/dividends.copy";

/**
 * The reasoning behind the dividends panel, kept apart from the drawing so
 * it can be tested: which financial year a dividend falls in, each year's
 * total, how a dividend's working reads, and which ones are worth following up.
 */

// ─── Amounts ────────────────────────────────────────────────────────────

/** "910.00" → 91000. Amounts are added in whole paise so totals never drift. */
export const toPaise = (amount: string): number => Math.round(Number(amount) * 100);

/** 91000 → "910.00", the way the API writes an amount. */
export const fromPaise = (paise: number): string => (paise / 100).toFixed(2);

/** Paise are written only when an amount has any. */
export const paiseShown = (amount: string): 0 | 2 => (toPaise(amount) % 100 === 0 ? 0 : 2);

/** A dividend's amount as it is written: "₹910", "₹1,488.50". */
export const rupees = (amount: string): string =>
	formatMoney(amount, { decimals: paiseShown(amount) });

/** An amount as a person would type it, to start a field from: "910", "1488.50". */
export const typedAmount = (amount: string): string =>
	(toPaise(amount) / 100).toFixed(paiseShown(amount));

/**
 * What was announced per share: "₹26.00", "₹6.50". An announcement finer
 * than a paisa ("2.125") is written out in full rather than rounded, so the
 * working still multiplies out.
 */
export const perShare = (amountPerShare: string): string => {
	const [whole = "0", fraction = ""] = amountPerShare.split(".");
	return fraction.length > 2
		? `${formatMoney(whole)}.${fraction}`
		: formatMoney(amountPerShare, { decimals: 2 });
};

/** "1284" → "1,284"; "12.500" → "12.5". */
export const shareCount = (quantity: string): string => {
	const n = Number(quantity);
	if (!Number.isFinite(n)) return quantity;
	const [whole = "0", fraction = ""] = n.toFixed(6).split(".");
	const trimmed = fraction.replace(/0+$/, "");
	return trimmed ? `${groupIndian(whole)}.${trimmed}` : groupIndian(whole);
};

type Working = Pick<Dividend, "quantity" | "amountPerShare" | "source">;

/** "1,284 shares × ₹5.00" — or null for one a person entered, which has no working. */
export const sharesTimesPrice = (dividend: Working): string | null => {
	const quantity = Number(dividend.quantity);
	if (dividend.source !== "feed" || !(quantity > 0)) return null;
	return D.shares(shareCount(dividend.quantity), perShare(dividend.amountPerShare), quantity === 1);
};

/** The total that returns count, as the API would write it. */
export const countedTotal = (dividends: readonly Pick<Dividend, "amount" | "counted">[]): string =>
	fromPaise(dividends.reduce((paise, d) => (d.counted ? paise + toPaise(d.amount) : paise), 0));

// ─── What reached the bank ──────────────────────────────────────────────

/** A difference as a person reads it: how much, and which way. */
interface Gap {
	/** The size of it, unsigned: "642.00". */
	amount: string;
	/** Less reached the bank than was announced (tax deducted at source, most often). */
	less: boolean;
}

/** A signed difference ("-642.00") → its size and direction, or null when there is none. */
export const readGap = (difference: string | null): Gap | null => {
	if (difference === null) return null;
	const paise = toPaise(difference);
	if (!Number.isFinite(paise) || paise === 0) return null;
	return { amount: fromPaise(Math.abs(paise)), less: paise < 0 };
};

/** What typing `received` would show against what returns count, while the person types. */
export const gapBetween = (received: string, counted: string): Gap | null =>
	readGap(fromPaise(toPaise(received) - toPaise(counted)));

type Followed = Pick<Dividend, "counted" | "state" | "difference">;

/**
 * Worth following up: counted, and either marked as not come or recorded
 * with a different amount. The same rule the server's `followUp` tally uses.
 */
export const needsFollowUp = (dividend: Followed): boolean =>
	dividend.counted && (dividend.state === "missing" || readGap(dividend.difference) !== null);

/** What can be said about a dividend besides recording what reached the bank. */
export type RowChoice = "arrived" | "missing" | "clear";

/**
 * The choices a row's menu offers beside "Record what reached the bank":
 * nothing recorded → it arrived as announced, or it hasn't come; recorded →
 * it hasn't come after all, or clear it; marked as not come → clear it. One
 * added by hand is a record only, so only that record can change.
 */
export const rowChoices = (dividend: Pick<Dividend, "counted" | "state">): RowChoice[] => {
	if (!dividend.counted) return [];
	if (dividend.state === "open") return ["arrived", "missing"];
	if (dividend.state === "received") return ["missing", "clear"];
	return ["clear"];
};

/** The amount a receipt starts from: what was recorded, else what returns count. */
export const startingAmount = (dividend: Pick<Dividend, "amount" | "receivedAmount">): string =>
	typedAmount(dividend.receivedAmount ?? dividend.amount);

// ─── Financial years ────────────────────────────────────────────────────

/** The financial year (April to March) a day falls in, by the year it starts: "2026-03-31" → 2025. */
export const financialYearOf = (isoDate: string): number => {
	const year = Number(isoDate.slice(0, 4));
	const month = Number(isoDate.slice(5, 7));
	return month >= 4 ? year : year - 1;
};

/** 2026 → "2026–27"; 1999 → "1999–00". */
export const financialYearLabel = (startYear: number): string =>
	`${startYear}–${String((startYear + 1) % 100).padStart(2, "0")}`;

export interface DividendYear<T> {
	/** The year the financial year starts in. */
	startYear: number;
	/** "2026–27" */
	label: string;
	/** Newest first. */
	dividends: T[];
	/** Counted in returns that year. */
	total: string;
	/** Nothing recorded yet. */
	open: number;
	/** Not come, or a different amount reached the bank. */
	followUp: number;
}

type Dated = Pick<Dividend, "exDate" | "amount" | "state" | "counted" | "difference">;

/**
 * The dividends by financial year, newest year first and newest dividend
 * first within it. A dividend belongs to the year of its ex-date — the day
 * returns count it on, whatever reached the bank and whenever — so each
 * year's total is what that year's return carries.
 */
export const groupByFinancialYear = <T extends Dated>(
	dividends: readonly T[],
): DividendYear<T>[] => {
	const byYear = new Map<number, T[]>();
	for (const dividend of dividends) {
		const year = financialYearOf(dividend.exDate);
		const inYear = byYear.get(year);
		if (inYear) inYear.push(dividend);
		else byYear.set(year, [dividend]);
	}
	return [...byYear.entries()]
		.sort(([a], [b]) => b - a)
		.map(([startYear, inYear]) => ({
			startYear,
			label: financialYearLabel(startYear),
			// A stable sort: ties stay in the order the server sent (newest first).
			dividends: [...inYear].sort((a, b) => b.exDate.localeCompare(a.exDate)),
			total: countedTotal(inYear),
			open: inYear.filter((d) => d.counted && d.state === "open").length,
			followUp: inYear.filter(needsFollowUp).length,
		}));
};

// ─── How one dividend reads ─────────────────────────────────────────────

/** The name to call a script by: its name, or its symbol when it has none. */
export const scriptName = (script: { name: string; symbol: string }): string =>
	script.name.trim() || script.symbol;

/**
 * The quiet line under a script's name, as its parts: the ex-date and the
 * working that make up what returns count. One a person entered has no
 * working and is not counted, and says so.
 */
export const dividendFacts = (
	dividend: Working & Pick<Dividend, "exDate" | "counted" | "capitalAmount">,
): string[] => {
	if (!dividend.counted) return [D.notCounted];
	const working = sharesTimesPrice(dividend);
	// A trust's repayment of capital is paid out with the rest, but it is not income.
	const capital = toPaise(dividend.capitalAmount) > 0 ? [D.capitalBack(rupees(dividend.capitalAmount))] : [];
	return [D.exDate(formatDate(dividend.exDate)), ...(working ? [working] : []), ...capital];
};

// ─── What a person types ────────────────────────────────────────────────

/**
 * An amount as typed ("₹ 6,420.5") → the form the server takes ("6420.5"),
 * or null when it is not an amount in rupees and paise.
 */
export const parseAmount = (text: string): string | null => {
	const cleaned = text.replace(/[₹,\s]/g, "");
	return /^\d{1,15}(\.\d{1,2})?$/.test(cleaned) ? cleaned : null;
};

/** Whether a typed day is a whole calendar date. */
export const isDay = (date: string): boolean =>
	/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`));

/** Today as a calendar date in the viewer's own time zone. */
export const todayIso = (now: Date = new Date()): string => {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

interface RefusalLike {
	status?: number;
	data?: { fieldErrors?: Record<string, string[] | undefined> };
}

/** Whether the server understood the request and said no — its message is then written for the person. */
export const isRefusal = (error: unknown): boolean => (error as RefusalLike | null)?.status === 400;

/** The server's own words about one field, when that is what it refused. */
export const fieldRefusal = (error: unknown, field: string): string | undefined =>
	(error as RefusalLike | null)?.data?.fieldErrors?.[field]?.[0];
