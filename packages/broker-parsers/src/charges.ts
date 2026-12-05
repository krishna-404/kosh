import type { ChargeType } from "@connected-repo/zod-schemas/enums.zod";
import { classifyDhanLedgerLine } from "./dhan/ledger-classifier.js";
import type { LedgerClassification, LedgerLine } from "./rows.js";
import { classifyZerodhaLedgerLine } from "./zerodha/ledger-classifier.js";

// What kind of charge a ledger line is, read again by the very rule that
// classified it on the way in (its name is kept with the cash flow): a DP
// charge on a sale, and of which share; the demat account's yearly fee;
// anything else. The classifiers stay the one place that knows a broker's
// wording. Pure.

export interface LedgerCharge {
	kind: ChargeType;
	/** The share a DP charge was for, as the broker names it. */
	symbol: string | null;
}

/** Each broker's classifier, by its rules' prefix (Zerodha's rules have none). */
const CLASSIFIERS: readonly [prefix: string, classify: (line: LedgerLine) => LedgerClassification][] = [
	["dhan_", classifyDhanLedgerLine],
	["", classifyZerodhaLedgerLine],
];

/**
 * `rule` is the name kept on the line's classification. A line a person
 * classified, or one from Kosh's own layout, matches no broker's rule: it is
 * `other`.
 */
export function chargeOfLine(rule: string, line: LedgerLine): LedgerCharge {
	const classify = CLASSIFIERS.find(([prefix]) => rule.startsWith(prefix))?.[1];
	const again = classify?.(line);
	if (!again || again.rule !== rule || again.classification !== "charge") return { kind: "other", symbol: null };
	return { kind: again.chargeType ?? "other", symbol: again.symbol ?? null };
}
