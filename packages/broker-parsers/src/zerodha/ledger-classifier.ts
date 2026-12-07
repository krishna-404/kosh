
import type { LedgerClassification, LedgerLine } from "../rows.js";

/**
 * Rule engine mapping a Zerodha ledger line → Kosh cash-flow classification.
 *
 * `voucher_type` does most of the work (docs/research/broker-exports.md §2);
 * narration regexes add references for dedupe and symbol attribution. Rules
 * are ordered and FIRST-MATCH-WINS; anything unmatched comes back with
 * classification null + confidence "low" — the import pipeline turns those
 * into user prompts. NEVER add a catch-all guess: a wrongly classified flow
 * silently corrupts XIRR, an unclassified one just asks the user.
 */
interface Rule {
	name: string;
	/** Unset only where the wording alone cannot mean anything else. */
	voucherType?: string;
	pattern: RegExp;
	/** When set, the line's cost center must match too (Console's segment: "NSE-F&O - Z"). */
	costCenter?: RegExp;
	classify: (m: RegExpMatchArray) => Omit<LedgerClassification, "rule">;
}

const REFERENCE_RE = /reference number\s+([a-z0-9]+)/i;

const RULES: Rule[] = [
	{
		name: "funds_added",
		voucherType: "Bank Receipts",
		pattern: /^Funds added/i,
		classify: () => ({ classification: "external_deposit", confidence: "high" }),
	},
	{
		name: "payout",
		voucherType: "Bank Payments",
		pattern: /^(?:Instant\s+)?Payout of/i,
		classify: (m) => ({
			classification: "external_withdrawal",
			confidence: "high",
			reference: m.input?.match(REFERENCE_RE)?.[1],
		}),
	},
	{
		// Broker-forced quarterly settlement: still real money leaving for the
		// user's bank account — an external withdrawal for return math.
		name: "quarterly_settlement",
		voucherType: "Bank Payments",
		pattern: /quarterly settlement/i,
		classify: (m) => ({
			classification: "external_withdrawal",
			confidence: "high",
			reference: m.input?.match(REFERENCE_RE)?.[1],
		}),
	},
	{
		name: "auto_settled",
		voucherType: "Bank Payments",
		pattern: /^Funds auto-settled/i,
		classify: () => ({ classification: "external_withdrawal", confidence: "high" }),
	},
	{
		// Cash leg of trades. Internal: the money moved against securities,
		// not in or out of the account — excluded from external flows.
		name: "net_settlement",
		voucherType: "Book Voucher",
		// Older lines read "Net settlement  for  NSE-Equity" — spaces doubled.
		pattern: /^Net settlement\s+for\s+.*?settlement number:\s*(\S+)/i,
		classify: (m) => ({
			classification: "trade_settlement",
			confidence: "high",
			reference: m[1],
		}),
	},
	{
		name: "dp_charges",
		voucherType: "Journal Entry",
		pattern: /^DP Charges for Sale of\s+(\S+)/i,
		classify: (m) => ({
			classification: "charge",
			confidence: "high",
			chargeType: "dp_charge",
			symbol: m[1],
		}),
	},
	{
		// Interest on a debit balance: "Delayed payment charges for May - 2025".
		name: "delayed_payment",
		voucherType: "Journal Entry",
		pattern: /^Delayed payment charges/i,
		classify: () => ({ classification: "interest", confidence: "high" }),
	},
	{
		// An F&O day's money: premiums paid and received, futures' profit or
		// loss, and that day's charges, netted — "Net obligation for (NSE)
		// Equity F&O". Kept apart from shares (`fno`), never a share's payment.
		name: "fno_obligation",
		voucherType: "Book Voucher",
		costCenter: /F&O/i,
		pattern: /^Net obligation for .*F&O/i,
		classify: () => ({ classification: "fno", confidence: "high" }),
	},
	{
		// What Zerodha charges when it squares off an F&O position itself or
		// takes an order by phone — "Call and Trade charges(Auto Square Off)".
		name: "fno_call_and_trade",
		voucherType: "Journal Entry",
		costCenter: /F&O/i,
		pattern: /^Call and Trade charges/i,
		classify: () => ({ classification: "fno", confidence: "high" }),
	},
	{
		// Zerodha's fee for adding money through the payment gateway ("Being
		// payment gateway charges debited for …"), and that fee given back
		// ("Reversal of payment gateway charges"): a charge either way, its sign
		// saying which. Matched on the wording alone, which nothing else uses.
		name: "payment_gateway",
		pattern: /^(?:Being\s+|Reversal\s+of\s+)?payment\s+gateway\s+charges/i,
		classify: () => ({ classification: "charge", confidence: "high", chargeType: "other" }),
	},
	{
		// Brokerage on F&O trades charged after the day, and its reversal:
		// "Brokerage for F&O trades on 2023-12-29", "Reversal of F&O Brokerage
		// for 2023-12-29". Part of F&O's result, like the day's own charges.
		name: "fno_brokerage",
		pattern: /^(?:Reversal\s+of\s+)?(?:F&O\s+Brokerage|Brokerage\s+for\s+F&O)/i,
		classify: () => ({ classification: "fno", confidence: "high" }),
	},
	{
		// Brokerage, or SEBI's turnover fee, charged or given back on its own line:
		// "Reversal of Brokerage for 2021-11-04" (Zerodha sometimes puts two
		// spaces before "for"), "SEBI turnover fees for 01/04/2021 to
		// 04/05/2021". On the F&O segment it is F&O's.
		name: "fno_trading_fee",
		costCenter: /F&O/i,
		pattern: /^(?:Reversal\s+of\s+)?(?:Brokerage\s+for|SEBI\s+turnover\s+fees?)\b/i,
		classify: () => ({ classification: "fno", confidence: "high" }),
	},
	{
		name: "trading_fee",
		pattern: /^(?:Reversal\s+of\s+)?(Brokerage\s+for|SEBI\s+turnover\s+fees?)\b/i,
		classify: (m) => ({
			classification: "charge",
			confidence: "high",
			chargeType: /^SEBI/i.test(m[1] ?? "") ? "sebi_fee" : "brokerage",
		}),
	},
	{
		name: "demat_amc",
		voucherType: "Journal Entry",
		pattern: /^AMC for Demat Account/i,
		classify: () => ({ classification: "charge", confidence: "high", chargeType: "amc" }),
	},
];

export function classifyZerodhaLedgerLine(line: LedgerLine): LedgerClassification {
	for (const rule of RULES) {
		if (rule.voucherType && line.voucherType !== rule.voucherType) continue;
		if (rule.costCenter && !rule.costCenter.test(line.costCenter)) continue;
		const m = line.particulars.match(rule.pattern);
		if (m) return { ...rule.classify(m), rule: rule.name };
	}
	return { classification: null, confidence: "low", rule: "unmatched" };
}
