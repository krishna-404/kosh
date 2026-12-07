/**
 * The same ledger lines, arriving through a second export.
 *
 * A ledger line is "already in" when the same day, words and amount are in.
 * But one deposit can come in twice with other words: from a broker's API
 * and from its downloaded file, or typed into Kosh's own cash table — and
 * then it would count twice, doubling what was put in.
 *
 * So a new line is also already in when, on its day, a line of the same
 * amount is in under words this file does not carry anywhere on that day (it
 * came from elsewhere). Each such line stands for one new line at most.
 * Statements cover whole days, so a line the file shares with what is in is
 * this export's own and never stands in for another.
 */

export interface MoneyLine {
	id: string;
	/** YYYY-MM-DD */
	date: string;
	narration: string;
	/** Signed: + money in, − money out. */
	amount: string;
}

const cents = (amount: string): number => Math.round(Number(amount) * 100);
const exact = (l: MoneyLine): string => `${l.date}|${l.narration.trim()}|${cents(l.amount)}`;
const byAmount = (l: MoneyLine): string => `${l.date}|${cents(l.amount)}`;

/**
 * The ids of `fresh` lines (a file's lines not already in by their words)
 * that are lines already in through another export. `file` is every line of
 * the file; `existing`, the account's live lines.
 */
export function sameLinesElsewhere(fresh: MoneyLine[], file: MoneyLine[], existing: MoneyLine[]): Set<string> {
	const fileWords = new Set(file.map(exact));
	const elsewhere = new Map<string, number>();
	for (const l of existing) {
		if (fileWords.has(exact(l))) continue;
		elsewhere.set(byAmount(l), (elsewhere.get(byAmount(l)) ?? 0) + 1);
	}
	const found = new Set<string>();
	for (const l of fresh) {
		const left = elsewhere.get(byAmount(l)) ?? 0;
		if (left === 0) continue;
		elsewhere.set(byAmount(l), left - 1);
		found.add(l.id);
	}
	return found;
}
