import type { ZerodhaLedgerLine } from "../zerodha/ledger.js";
import type { LedgerClassification } from "../zerodha/ledger-classifier.js";

/**
 * Dhan ledger line (from the API: `voucherType` = Dhan's `voucherdesc`,
 * `particulars` = its `narration`) → Kosh classification.
 *
 * Only what Dhan's own documentation shows is classified: money paid in
 * (`PAYIN`, "FUNDS DEPOSITED") and money paid out (`PAYOUT`, "FUNDS
 * WITHDRAWN"/"PAYOUT"). Every other line — trade bills, charges, interest —
 * comes back unclassified and becomes a question, until a real Dhan ledger
 * has been looked at and rules added here. Same rule as Zerodha's: never a
 * catch-all guess, because a wrongly classified flow silently skews XIRR.
 */
interface Rule {
	name: string;
	voucher: RegExp;
	narration: RegExp;
	classification: NonNullable<LedgerClassification["classification"]>;
}

const RULES: Rule[] = [
	{
		name: "dhan_payin",
		voucher: /^PAY\s*IN$/i,
		narration: /FUNDS?\s+(DEPOSITED|ADDED|RECEIVED)|PAY\s*IN/i,
		classification: "external_deposit",
	},
	{
		name: "dhan_payout",
		voucher: /^PAY\s*OUT$/i,
		narration: /FUNDS?\s+(WITHDRAWN|PAID|TRANSFERRED)|PAY\s*OUT|WITHDRAW/i,
		classification: "external_withdrawal",
	},
];

export function classifyDhanLedgerLine(line: ZerodhaLedgerLine): LedgerClassification {
	for (const rule of RULES) {
		if (!rule.voucher.test(line.voucherType.trim())) continue;
		if (!rule.narration.test(line.particulars)) continue;
		// The direction must agree with the kind: money in is a credit, money out a debit.
		const credit = Number(line.credit) > 0;
		const debit = Number(line.debit) > 0;
		if (rule.classification === "external_deposit" ? !credit || debit : !debit || credit) continue;
		return { classification: rule.classification, confidence: "high", rule: rule.name };
	}
	return { classification: null, confidence: "low", rule: "unmatched" };
}
