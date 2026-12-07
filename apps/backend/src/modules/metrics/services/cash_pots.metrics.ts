import type { CashFor } from "@connected-repo/zod-schemas/kosh/people.zod";
import type { AccountSeries, ExternalFlow } from "./series.types.metrics";

// Whose cash it is when one account trades both shares and F&O (ADR-040).
// A statement never says which rupee was meant for what, so a rule does:
// while F&O is being traded (an F&O line within `FNO_ACTIVE_DAYS`), the
// account's cash is F&O's margin; otherwise it is the shares' own cash,
// waiting to be invested. The owner can say instead that the cash is always
// the shares' or always F&O's (`broker_accounts.cash_for`).
//
// The shares' part keeps its holdings and its own cash. When the cash
// changes hands, what moves is money moved between the shares and F&O
// (`what: "fno"`), never a deposit or a withdrawal. While the cash is F&O's
// the shares are counted on their trade dates: a share bought is money
// handed over from F&O that day, one sold is money handed back, and a charge
// for the shares (brokerage, taxes, DP) stays theirs, paid with money handed
// over the day it was taken. A deposit, withdrawal or interest while the
// cash is F&O's is F&O's, and F&O keeps the cash past its 30 days while the
// balance is below zero: a debt it ran up is not passed to the shares. No
// database here.

/** After an F&O line, the cash is F&O's margin for this many days. */
const FNO_ACTIVE_DAYS = 30;

/** For each day of the series: is the cash F&O's that day? */
function fnoCashDays(s: AccountSeries, rule: CashFor): Uint8Array {
	const n = s.dates.length;
	const days = new Uint8Array(n);
	if (rule === "shares" || s.fno.length === 0) return days;
	if (rule === "fno") return days.fill(1);
	const index = new Map(s.dates.map((d, i) => [d, i]));
	for (const line of s.fno) {
		const from = index.get(line.date);
		if (from === undefined) continue;
		for (let i = from; i < Math.min(n, from + FNO_ACTIVE_DAYS); i++)
			days[i] = 1;
	}
	// Still in debt when its days end: the cash stays F&O's until the debt is
	// paid off.
	for (let i = 1; i < n; i++)
		if (
			days[i] === 0 &&
			days[i - 1] === 1 &&
			(s.cash[i - 1] as number) < -0.005
		)
			days[i] = 1;
	return days;
}

/**
 * The shares' part of an account that also trades F&O: its holdings plus
 * the cash that is its own by `rule`, with money handed to and from F&O as
 * moved. An account with no F&O is returned as it is.
 */
export function sharesPart(s: AccountSeries, rule: CashFor): AccountSeries {
	if (s.fno.length === 0 || s.asset) return s;
	const n = s.dates.length;
	const fnoDay = fnoCashDays(s, rule);
	const index = new Map(s.dates.map((d, i) => [d, i]));
	const isFno = (date: string) => {
		const i = index.get(date);
		return i !== undefined && fnoDay[i] === 1;
	};

	const cash = new Float64Array(n);
	const total = new Float64Array(n);
	const handovers: ExternalFlow[] = [];
	for (let d = 0; d < n; d++) {
		cash[d] = fnoDay[d] ? 0 : (s.cash[d] as number);
		total[d] = (s.securities[d] as number) + (cash[d] as number);
		// The cash changes hands at the start of a day: what was there at the
		// end of the day before goes with it.
		if (d === 0 || fnoDay[d] === fnoDay[d - 1]) continue;
		const before = s.cash[d - 1] as number;
		if (Math.abs(before) < 0.005) continue;
		handovers.push({
			id: `cash:${s.accountId}:${s.dates[d]}`,
			date: s.dates[d] as string,
			amount: fnoDay[d] ? -before : before,
			what: "fno",
		});
	}
	// A share bought while the cash is F&O's was paid for with F&O's cash;
	// one sold handed its money to F&O. A charge for the shares taken from
	// F&O's cash was paid for them the same way.
	for (const [i, t] of s.trades.entries()) {
		if (t.paidToBank || !isFno(t.date)) continue;
		handovers.push({
			id: `cash:${s.accountId}:trade:${i}`,
			date: t.date,
			amount: t.side === "buy" ? t.value : -t.value,
			what: "fno",
		});
	}
	for (const [i, fee] of s.fees.entries()) {
		if (!isFno(fee.date) || Math.abs(fee.amount) < 0.005) continue;
		handovers.push({
			id: `cash:${s.accountId}:charge:${i}`,
			date: fee.date,
			amount: fee.amount,
			what: "fno",
		});
	}

	// Kept: what is the shares' whatever the day (dividends and sales paid to
	// the bank, a manager's fee), and the rest on the shares' own days. An
	// F&O line on a day the cash is F&O's stays inside F&O's cash; on one the
	// cash is the shares' (the owner said so), it took from or added to the
	// shares' cash, so it stays as money moved.
	const own = (f: ExternalFlow) =>
		f.what === "dividend" ||
		f.what === "tendered" ||
		f.what === "manager_fee" ||
		!isFno(f.date);
	const flows = [...s.flows.filter(own), ...handovers].sort((a, b) =>
		a.date.localeCompare(b.date),
	);
	return {
		...s,
		cash,
		total,
		flows,
		interest: s.interest.filter((i) => !isFno(i.date)),
	};
}
