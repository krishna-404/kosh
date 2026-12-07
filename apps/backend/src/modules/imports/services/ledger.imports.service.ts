import { db } from "@backend/db/db";
import { validateLedgerBalances } from "@connected-repo/broker-parsers/ledger-validator";
import type {
	LedgerLine,
	LedgerMeta,
} from "@connected-repo/broker-parsers/rows";
import { sameLinesElsewhere } from "@connected-repo/broker-parsers/same-lines";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import type { CashFlowClassification } from "@connected-repo/zod-schemas/enums.zod";
import { type Analysis, chunks, toEpoch } from "../lib/analysis.imports";
import { signedFlowAmount, toMoney } from "../lib/decimal.imports";
import { ledgerLineHash } from "../lib/hash.imports";

// A cash ledger — from any source — analysed: its running balance replayed
// to the paisa, lines already in counted out, each new line classified by
// the source's own rules (or left as a question); and writing the new lines
// as raw rows, a classification event each and the cash flows.

/** What Kosh takes a ledger line to be, when it is sure — and the rule that said so. */
export type Classify<TLine> = (line: TLine) => {
	classification: CashFlowClassification | null;
	rule: string;
};

export async function analyzeLedger<TLine extends LedgerLine>(
	accountId: string,
	parsed: ParseResult<TLine, LedgerMeta>,
	classify: Classify<TLine>,
): Promise<Analysis> {
	const errors = parsed.errors.map((e) => ({ row: e.row, message: e.message }));
	// The lines must reproduce the statement's own running balance, to the paisa.
	const balance = validateLedgerBalances(parsed.rows, parsed.meta);
	for (const e of balance.errors)
		errors.push({ row: e.row, message: e.message });

	// Lines already in, counted — two identical lines on one day are two lines.
	const existing = await db.rawLedgerLines
		.where({ accountId, isLive: true })
		.select("postedDate", "narration", "debit", "credit");
	const inAlready = new Map<string, number>();
	for (const l of existing) {
		const hash = ledgerLineHash({ accountId, ...l });
		inAlready.set(hash, (inAlready.get(hash) ?? 0) + 1);
	}

	const entries = parsed.rows.map((line) => {
		const hash = ledgerLineHash({
			accountId,
			postedDate: line.postingDate,
			narration: line.particulars,
			debit: line.debit,
			credit: line.credit,
		});
		const left = inAlready.get(hash) ?? 0;
		if (left > 0) inAlready.set(hash, left - 1);
		return { line, duplicate: left > 0, ...classify(line) };
	});
	// The same money already in under other words: another export of these lines.
	const asMoney = (
		l: {
			postedDate: string;
			narration: string;
			debit: string | null;
			credit: string | null;
		},
		id: string,
	) => ({
		id,
		date: l.postedDate,
		narration: l.narration,
		amount: signedFlowAmount(l.debit, l.credit),
	});
	const fileLines = entries.map((e, i) =>
		asMoney(
			{
				postedDate: e.line.postingDate,
				narration: e.line.particulars,
				debit: e.line.debit,
				credit: e.line.credit,
			},
			String(i),
		),
	);
	const elsewhere = sameLinesElsewhere(
		fileLines.filter((_, i) => !entries[i]?.duplicate),
		fileLines,
		existing.map((l, i) => asMoney(l, `existing:${i}`)),
	);
	for (const i of elsewhere) {
		const entry = entries[Number(i)];
		if (entry) entry.duplicate = true;
	}
	const fresh = entries.filter((e) => !e.duplicate);
	const questions = fresh.filter((e) => e.classification === null).length;

	return {
		summary: {
			total: parsed.rows.length + parsed.errors.length,
			new: fresh.length,
			duplicate: entries.length - fresh.length,
			error: errors.length,
			questions,
			...(elsewhere.size > 0 ? { sameElsewhere: elsewhere.size } : {}),
		},
		span: parsed.meta.postingDateSpan,
		errors,
		rows: entries.map((e) => ({
			ref: String(e.line.row),
			date: e.line.postingDate,
			text: e.line.particulars,
			amount: signedFlowAmount(e.line.debit, e.line.credit),
			status: e.duplicate
				? "duplicate"
				: e.classification === null
					? "question"
					: "new",
		})),
		problem: null,
		meta: {
			openingBalance: parsed.meta.openingBalance
				? toMoney(parsed.meta.openingBalance)
				: null,
			closingBalance: parsed.meta.closingBalance
				? toMoney(parsed.meta.closingBalance)
				: null,
		},
		write: async (batchId) => {
			for (const group of chunks(fresh)) {
				const raws = await db.rawLedgerLines
					.createMany(
						group.map((e) => ({
							batchId,
							accountId,
							postedDate: e.line.postingDate,
							valueDate: null,
							narration: e.line.particulars,
							debit: e.line.debit,
							credit: e.line.credit,
							runningBalance: e.line.netBalance,
							brokerVoucherId: null,
							rawRow: { ...e.line } as Record<string, unknown>,
							lineNo: e.line.row,
						})),
					)
					.select("id");
				await recordClassified(
					accountId,
					batchId,
					group.flatMap((e, i) =>
						e.classification === null
							? []
							: [
									{
										rawId: raws[i]?.id as string,
										line: e.line,
										classification: e.classification,
										rule: e.rule,
									},
								],
					),
				);
			}
		},
	};
}

/** A line a broker's rule is sure of, ready to count: the stored row it came from and what it was. */
export interface ClassifiedLine {
	rawId: string;
	line: Pick<LedgerLine, "postingDate" | "debit" | "credit">;
	classification: CashFlowClassification;
	rule: string;
}

/**
 * Lines of one upload counted as what a rule says they are: an event saying
 * which rule, and the cash flow. The same whether the lines are new or were
 * stored earlier and are only now recognised.
 */
export async function recordClassified(
	accountId: string,
	batchId: string,
	lines: readonly ClassifiedLine[],
): Promise<void> {
	if (lines.length === 0) return;
	const events = await db.events
		.createMany(
			lines.map((l) => ({
				accountId,
				kind: "cash_flow_classified" as const,
				payload: { batchId, rawLedgerLineId: l.rawId, rule: l.rule },
				actor: "system" as const,
				occurredAt: toEpoch(l.line.postingDate),
			})),
		)
		.select("id");
	await db.cashFlows.createMany(
		lines.map((l, i) => {
			const amount = signedFlowAmount(l.line.debit, l.line.credit);
			return {
				accountId,
				flowDate: l.line.postingDate,
				amount,
				currency: "INR",
				classification: l.classification,
				sourceLedgerLineId: l.rawId,
				classifiedEventId: events[i]?.id as string,
				inrAmount: amount,
			};
		}),
	);
}
