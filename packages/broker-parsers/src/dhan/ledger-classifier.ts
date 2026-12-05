import type { ZerodhaLedgerLine } from "../zerodha/ledger.js";
import type { LedgerClassification } from "../zerodha/ledger-classifier.js";

/**
 * Dhan ledger line → Kosh classification, by the line's kind (`voucherType`,
 * the short one of Dhan's `narration` / `voucherdesc`, see api.ts).
 *
 * The kinds are the ones a real Dhan ledger carried (Jul 2023 – Dec 2026,
 * 122 lines, every one of them covered here), plus the docs' own example
 * (`PAYIN`). Each rule also checks the direction, so a reversal — money
 * coming back on a charge, a deposit that went out — is not classified and
 * becomes a question. Anything else (an F&O or commodity line, interest, a
 * kind not seen yet) is a question too: never a catch-all guess, because a
 * wrongly classified flow silently skews XIRR.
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

export function classifyDhanLedgerLine(line: ZerodhaLedgerLine): LedgerClassification {
	const kind = line.voucherType.trim().replace(/\s+/g, " ");
	const credit = Number(line.credit) > 0;
	const debit = Number(line.debit) > 0;
	for (const rule of RULES) {
		if (!rule.kind.test(kind)) continue;
		if (rule.direction === "in" && (!credit || debit)) continue;
		if (rule.direction === "out" && (!debit || credit)) continue;
		return { ...rule.result, confidence: "high", rule: rule.name };
	}
	return { classification: null, confidence: "low", rule: "unmatched" };
}
