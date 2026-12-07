import { db } from "@backend/db/db";
import {
	addDays,
	todayInIndia,
} from "@backend/modules/metrics/services/dates.metrics";
import {
	type DetectedStatement,
	detectStatement,
} from "@connected-repo/broker-parsers/detect";
import type { LedgerLine } from "@connected-repo/broker-parsers/rows";
import {
	type StatedPeriod,
	statedPeriod,
} from "@connected-repo/broker-parsers/stated-period";
import {
	findHeaderRow,
	isBlankRow,
	type Sheet,
	snakeHeader,
} from "@connected-repo/broker-parsers/table";
import {
	parseTemplateCash,
	parseTemplateTrades,
} from "@connected-repo/broker-parsers/template/template";
import { parseZerodhaHoldings } from "@connected-repo/broker-parsers/zerodha/holdings";
import { parseZerodhaLedger } from "@connected-repo/broker-parsers/zerodha/ledger";
import { classifyZerodhaLedgerLine } from "@connected-repo/broker-parsers/zerodha/ledger-classifier";
import { parseZerodhaTaxPnl } from "@connected-repo/broker-parsers/zerodha/tax-pnl";
import { parseZerodhaTaxPnlExits } from "@connected-repo/broker-parsers/zerodha/tax-pnl-exits";
import { parseZerodhaTradebook } from "@connected-repo/broker-parsers/zerodha/tradebook";
import type {
	StatementPreview,
	StatementUpload,
} from "@connected-repo/zod-schemas/kosh/statements.zod";
import type { Analysis, Problem } from "../lib/analysis.imports";
import { sha256HexOfBytes } from "../lib/hash.imports";
import {
	type ReadStatement,
	readStatement,
	UnreadableStatementError,
} from "../lib/statement_reader.imports";
import { addsCoverage } from "./coverage.imports.service";
import { analyzeHoldingRows } from "./holdings.imports.service";
import { analyzeLedger, type Classify } from "./ledger.imports.service";
import { analyzeTaxPnl } from "./tax_pnl.imports.service";
import { analyzeTaxPnlSales } from "./tax_pnl_sales.imports.service";
import { analyzeTradebook } from "./tradebook.imports.service";

// An uploaded file read and recognised — which broker, which kind — handed
// to the analyser for its kind, and checked: the right account, not the same
// file again, dates that make sense, every line readable. Changes nothing.

/** Nothing a broker's statement holds is older than this. */
const EARLIEST_DATE = "1990-01-01";
const PREVIEW_ROWS = 200;
const PREVIEW_ERRORS = 50;

const BROKER_NAME: Record<string, string> = {
	zerodha: "Zerodha",
	groww: "Groww",
	dhan: "Dhan",
	manual: "another broker",
	template: "Kosh’s own layout",
};

/**
 * Rebuild CSV text from a sheet, starting at its header row — for the
 * CSV-based parsers. The header is named as Console's CSV names it
 * (`posting_date`), whether the file said that or "Posting Date" (its
 * spreadsheet); blank rows a spreadsheet leaves between lines are dropped.
 */
function sheetToCsv(sheet: Sheet, header: readonly string[]): string | null {
	const found = findHeaderRow(sheet.rows, header);
	if (!found) return null;
	const quote = (cell: string) =>
		/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
	return sheet.rows
		.slice(found.rowIndex)
		.filter((row, i) => i === 0 || !isBlankRow(row))
		.map((row, i) =>
			(i === 0 ? row.map(snakeHeader) : row).map(quote).join(","),
		)
		.join("\n");
}

const zerodhaRule: Classify<LedgerLine> = (line) => {
	const guess = classifyZerodhaLedgerLine(line);
	// Kosh classifies only what it is sure of; the rest becomes a question.
	return {
		classification: guess.confidence === "high" ? guess.classification : null,
		rule: guess.rule,
	};
};

const KIND_WORDS: Record<DetectedStatement["kind"], string> = {
	tradebook: "tradebook",
	ledger: "ledger",
	holdings: "holdings statement",
	dividends: "dividend statement",
	tax_pnl: "Tax P&L",
};

interface Analysed {
	bytes: Buffer;
	sha256: string;
	detected: DetectedStatement | null;
	analysis: Analysis | null;
	/** The dates the file says it was downloaded for. */
	covers: StatedPeriod | null;
	preview: StatementPreview;
}

const EMPTY_SUMMARY = {
	total: 0,
	new: 0,
	duplicate: 0,
	error: 0,
	questions: 0,
};

export async function analyse(input: StatementUpload): Promise<Analysed> {
	const bytes = Buffer.from(input.contentBase64, "base64");
	const sha256 = sha256HexOfBytes(bytes);
	const account = await db.brokerAccounts
		.find(input.accountId)
		.select("id", "label", "broker");

	const stopped = (
		problem: Problem,
		detected: DetectedStatement | null = null,
		previous: StatementPreview["previous"] = null,
		dates: Pick<StatementPreview, "span" | "covers"> = {
			span: null,
			covers: null,
		},
	): Analysed => ({
		bytes,
		sha256,
		detected,
		analysis: null,
		covers: null,
		preview: {
			fileName: input.fileName,
			detected: detected && { broker: detected.broker, kind: detected.kind },
			canApply: false,
			problem,
			summary: EMPTY_SUMMARY,
			...dates,
			errors: [],
			rows: [],
			moreRows: 0,
			previous,
		},
	});

	let file: ReadStatement;
	try {
		file = await readStatement(bytes);
	} catch (error) {
		if (error instanceof UnreadableStatementError)
			return stopped({ code: "unreadable", message: error.message });
		throw error;
	}

	const detected = detectStatement(file.sheets);
	if (!detected)
		return stopped({
			code: "unrecognised",
			message:
				"Kosh doesn’t recognise this file. It reads Zerodha’s tradebook, ledger, holdings statement and Tax P&L as downloaded from Console, and — for any other broker — a table in Kosh’s own layout (date, type, symbol, isin, quantity, price for trades; date, description, money in, money out, balance for cash).",
		});
	if (detected.kind === "dividends")
		return stopped(
			{
				code: "unsupported",
				message:
					"This is a dividend statement. Kosh doesn’t need it: dividends are counted from the exchange’s announcements and the shares held on the day.",
			},
			detected,
		);
	// Kosh's own layout belongs to whichever account it is uploaded to.
	if (
		detected.broker !== "template" &&
		account.broker !== "manual" &&
		account.broker !== detected.broker
	)
		return stopped(
			{
				code: "wrong_broker",
				message: `This looks like a ${BROKER_NAME[detected.broker]} statement, but ${account.label} is a ${BROKER_NAME[account.broker]} account. Upload it to the ${BROKER_NAME[detected.broker]} account it belongs to.`,
			},
			detected,
		);

	// The very same file again.
	const same = await db.importBatches
		.where({ accountId: account.id, contentSha256: sha256, status: "applied" })
		.order({ createdAt: "DESC" })
		.select(
			"fileName",
			"appliedAt",
			"createdAt",
			"spanFrom",
			"spanTo",
			"coversFrom",
			"coversTo",
		)
		.takeOptional();
	if (same)
		return stopped(
			{
				code: "already_uploaded",
				message: "This file is already in. Nothing was added.",
			},
			detected,
			{
				fileName: same.fileName ?? input.fileName,
				at: same.appliedAt ?? same.createdAt,
			},
			{
				span:
					same.spanFrom && same.spanTo
						? { from: same.spanFrom, to: same.spanTo }
						: null,
				covers:
					same.coversFrom && same.coversTo
						? { from: same.coversFrom, to: same.coversTo }
						: null,
			},
		);

	const sheet = file.sheets.find((s) => s.name === detected.sheet) as Sheet;
	const tomorrow = addDays(todayInIndia(), 1);
	// The dates the file says it covers, when they make sense.
	const stated = statedPeriod(sheet.rows);
	let covers =
		stated && stated.from >= EARLIEST_DATE && stated.to <= tomorrow
			? stated
			: null;
	let analysis: Analysis;
	if (detected.kind === "tax_pnl") {
		const fno = parseZerodhaTaxPnl(file.sheets);
		const exits = parseZerodhaTaxPnlExits(file.sheets);
		covers ??=
			fno.meta.from && fno.meta.to
				? { from: fno.meta.from, to: fno.meta.to }
				: null;
		analysis = await analyzeTaxPnl(
			account.id,
			// A workbook that lists its sales is whole without an F&O sheet.
			exits.meta.found
				? {
						...fno,
						errors: fno.errors.filter(
							(e) => !(e.row === 0 && e.code === "bad_header"),
						),
					}
				: fno,
			exits.meta.found
				? await analyzeTaxPnlSales(
						account.id,
						exits.rows,
						covers,
						detected.broker,
					)
				: null,
		);
		for (const e of exits.errors)
			analysis.errors.push({ row: e.row, message: e.message });
		analysis.summary.error += exits.errors.length;
	} else if (detected.kind === "holdings") {
		analysis = await analyzeHoldingRows(
			account.id,
			parseZerodhaHoldings(sheet.rows),
			input.asOf,
		);
	} else if (detected.broker === "template") {
		analysis =
			detected.kind === "tradebook"
				? await analyzeTradebook(
						account.id,
						parseTemplateTrades(sheet.rows),
						account.broker,
					)
				: await analyzeLedger(
						account.id,
						parseTemplateCash(sheet.rows),
						(line) => ({
							classification: line.what,
							rule: line.what === null ? "unmatched" : "template_what",
						}),
					);
	} else {
		const header =
			detected.kind === "tradebook"
				? ["symbol", "isin", "trade date", "trade id"]
				: ["particulars", "posting date", "net balance"];
		const text = sheetToCsv(sheet, header);
		if (text === null)
			return stopped(
				{
					code: "unrecognised",
					message: "Kosh couldn’t find the table in this file.",
				},
				detected,
			);
		analysis =
			detected.kind === "tradebook"
				? await analyzeTradebook(
						account.id,
						parseZerodhaTradebook(text),
						detected.broker,
					)
				: await analyzeLedger(
						account.id,
						parseZerodhaLedger(text),
						zerodhaRule,
					);
	}

	let problem = analysis.problem;
	// A date centuries off — a typo, or not a typo — would have every figure
	// worked out day by day from then, and prices asked for from then.
	if (
		!problem &&
		analysis.span &&
		(analysis.span.from < EARLIEST_DATE || analysis.span.to > tomorrow)
	)
		problem = {
			code: "has_errors",
			message:
				analysis.span.from < EARLIEST_DATE
					? `This file has a line dated ${analysis.span.from}. Kosh takes dates from 1990 onwards — check the dates and upload it again.`
					: `This file has a line dated ${analysis.span.to}, which hasn’t come yet. Check the dates and upload it again.`,
		};
	if (!problem && analysis.errors.length > 0)
		problem = {
			code: "has_errors",
			message:
				detected.kind === "ledger"
					? `Some lines in this ledger can’t be read, or its balances don’t add up. Nothing will be added until the file is whole — ${detected.broker === "template" ? "fix the lines listed and upload it again" : "download it again from your broker"}.`
					: `Some lines in this ${KIND_WORDS[detected.kind]} can’t be read. Nothing will be added until the file is whole — ${detected.broker === "template" ? "fix the lines listed and upload it again" : "download it again from your broker"}.`,
		};
	// No new lines, but dates no file of its kind covered yet: it says nothing
	// happened in them, and that is worth keeping.
	const datesOnly =
		!problem &&
		analysis.summary.new === 0 &&
		covers !== null &&
		(detected.kind === "ledger" || detected.kind === "tradebook") &&
		(await addsCoverage(account.id, detected.kind, covers));
	if (!problem && !datesOnly && analysis.summary.new === 0)
		problem = {
			code: "nothing_new",
			message:
				analysis.summary.total === 0
					? detected.kind === "tax_pnl"
						? "This Tax P&L shows no F&O trading and no sales of shares in its year, so there is nothing to add."
						: `This ${KIND_WORDS[detected.kind]} has no lines in it.`
					: `All ${analysis.summary.duplicate} lines in this file are already in. Nothing was added.`,
		};

	return {
		bytes,
		sha256,
		detected,
		analysis,
		covers,
		preview: {
			fileName: input.fileName,
			detected: { broker: detected.broker, kind: detected.kind },
			canApply: problem === null,
			problem,
			summary: analysis.summary,
			span: analysis.span,
			covers,
			errors: analysis.errors.slice(0, PREVIEW_ERRORS),
			rows: analysis.rows.slice(0, PREVIEW_ROWS),
			moreRows: Math.max(0, analysis.rows.length - PREVIEW_ROWS),
			previous: null,
		},
	};
}
