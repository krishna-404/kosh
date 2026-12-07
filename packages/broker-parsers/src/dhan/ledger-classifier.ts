import type { LedgerClassification, LedgerLine } from "../rows.js";

/**
 * Dhan ledger line → Kosh classification, by the line's kind (`voucherType`,
 * the short one of Dhan's `narration` / `voucherdesc`, see api.ts).
 *
 * The kinds are the ones a real Dhan ledger carried (Jul 2023 – Dec 2026,
 * 122 lines, every one of them covered here), plus the docs' own example
 * (`PAYIN`). Each rule also checks the direction, so a reversal — money
 * coming back on a charge, a deposit that went out — is not classified and
 * becomes a question. Anything else (a commodity line, interest, a kind not
 * seen yet) is a question too: never a catch-all guess, because a wrongly
 * classified flow silently skews XIRR.
 *
 * F&O (ADR-032): a day's bill or a square-off charge on the F&O segment —
 * the line's exchange (`NSE_FNO`, `BSE_FNO`…) or its words ("…in Equity
 * Derivatives", "F&O") say so — is F&O's money (`fno`), kept apart from the
 * shares. No real F&O ledger has been seen yet: the segment names follow
 * Dhan's API (`NSE_FNO`), and a line that does not fit stays a question.
 *
 * "Trades Executed" is the day's net bill for cash-market trades, charges
 * included: on the real ledger every one equalled that day's trades plus
 * the charges Dhan listed on them, to the rupee.
 */
type Direction = "in" | "out" | "either";

interface Rule {
	name: string;
	kind: RegExp;
	direction: Direction;
	result: Pick<LedgerClassification, "classification" | "chargeType">;
}

const RULES: Rule[] = [
	{ name: "dhan_funds_deposited", kind: /^(funds\s+deposited|pay\s*in)$/i, direction: "in", result: { classification: "external_deposit" } },
	{ name: "dhan_funds_withdrawal", kind: /^(funds\s+withdrawal|pay\s*out)$/i, direction: "out", result: { classification: "external_withdrawal" } },
	{
		// Dhan sends idle money back to the bank (SEBI's running-account settlement).
		name: "dhan_settlement_to_bank",
		kind: /^(monthly|quarterly)\s+settlement$/i,
		direction: "out",
		result: { classification: "external_withdrawal" },
	},
	{ name: "dhan_trades_executed", kind: /^trades\s+executed$/i, direction: "either", result: { classification: "trade_settlement" } },
	{
		name: "dhan_dp_charges",
		kind: /^dp\s+transaction\s+charges$/i,
		direction: "out",
		result: { classification: "charge", chargeType: "dp_charge" },
	},
	{
		name: "dhan_square_off_charges",
		kind: /^intraday\s+square\s*off\s+charges$/i,
		direction: "out",
		result: { classification: "charge", chargeType: "other" },
	},
];

/** The F&O segment, by the line's exchange or its words. */
const FNO_SEGMENT = /^(NSE|BSE)_?(FNO|FO|DERIV)/i;
const FNO_WORDS = /\b(equity\s+)?derivatives?\b|\bF\s*&\s*O\b|\bfutures?\s*(and|&)\s*options?\b/i;
/** What an F&O day can put in the ledger: its bill, and a square-off charge. */
const FNO_KINDS = /^(trades\s+executed|intraday\s+square\s*off\s+charges)$/i;

const isFno = (line: LedgerLine): boolean =>
	FNO_SEGMENT.test(line.costCenter.trim()) || FNO_WORDS.test(line.particulars);

export function classifyDhanLedgerLine(line: LedgerLine): LedgerClassification {
	const kind = line.voucherType.trim().replace(/\s+/g, " ");
	const credit = Number(line.credit) > 0;
	const debit = Number(line.debit) > 0;
	if (FNO_KINDS.test(kind) && isFno(line))
		return { classification: "fno", confidence: "high", rule: "dhan_fno" };
	for (const rule of RULES) {
		if (!rule.kind.test(kind)) continue;
		if (rule.direction === "in" && (!credit || debit)) continue;
		if (rule.direction === "out" && (!debit || credit)) continue;
		return { ...rule.result, confidence: "high", rule: rule.name };
	}
	return { classification: null, confidence: "low", rule: "unmatched" };
}
