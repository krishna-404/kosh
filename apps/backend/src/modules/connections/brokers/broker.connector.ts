import type { Classify } from "@backend/modules/imports/services/ledger.imports.service";
import type {
	HoldingRow,
	HoldingsMeta,
	LedgerLine,
	LedgerMeta,
	TradebookMeta,
	TradeRow,
} from "@connected-repo/broker-parsers/rows";
import type { ParseResult } from "@connected-repo/broker-parsers/types";
import type { ConnectableBroker } from "@connected-repo/zod-schemas/kosh/connections.zod";

/**
 * What Kosh needs from a broker's API, and nothing about how a particular
 * broker does it. Each broker implements this in `brokers/<broker>/`; the
 * services only ever talk to a `BrokerConnector`, so adding a broker is a
 * new folder and a line in `brokers/registry.connections.ts` — no service,
 * router, table or screen changes.
 *
 * A connector turns the broker's answers into the same rows a downloaded
 * statement gives (`@connected-repo/broker-parsers/rows`); the import
 * pipeline does the rest exactly as for an upload.
 */

/** The holder's API app, as saved (unsealed only in memory, only on the server). */
export interface BrokerApp {
	clientId: string;
	apiKey: string;
	apiSecret: string;
}

/** A login: what the broker hands back, and until when it is good. */
export interface BrokerToken {
	clientId: string;
	/** The name the broker gives for the login, when it gives one. */
	name: string | null;
	accessToken: string;
	/** Epoch ms. */
	expiresAt: number;
}

export interface BrokerSession {
	clientId: string;
	accessToken: string;
}

/** One part of a read: the rows, the answer kept verbatim, and the name it is kept under. */
export interface ReadPart<TRow, TMeta> {
	parsed: ParseResult<TRow, TMeta>;
	/** The broker's answer, stored byte for byte as the batch's file. */
	raw: unknown;
	fileName: string;
}

/** Fills as a broker's API gives them: charges on the fill, and what was left out. */
export type ApiTradeRow = TradeRow & { charges?: string };
export type ApiTradebookMeta = TradebookMeta & {
	skipped: Record<string, number>;
};

export interface BrokerRead {
	holdings: ReadPart<HoldingRow, HoldingsMeta>;
	trades: ReadPart<ApiTradeRow, ApiTradebookMeta>;
	ledger: ReadPart<LedgerLine, LedgerMeta>;
}

/** What a read is doing, as it goes: the part, the window, and how many rows that part has so far. */
export interface ReadProgress {
	step: "holdings" | "trades" | "ledger";
	window: { from: string; to: string; index: number; count: number } | null;
	found: number;
}
export type ReportProgress = (progress: ReadProgress) => Promise<void>;

export interface BrokerConnector {
	broker: ConnectableBroker;
	/** The broker's name as people say it: "Dhan". */
	name: string;
	/** Nothing at this broker is older than this (YYYY-MM-DD). */
	earliest: string;
	/** Start a login: the consent to remember, and where to send the browser. */
	startLogin(app: BrokerApp): Promise<{ consentId: string; loginUrl: string }>;
	/** The browser came back with `tokenId`: exchange it for a login. */
	finishLogin(app: BrokerApp, tokenId: string): Promise<BrokerToken>;
	/** Another stretch on a login still good, if the broker allows it. */
	renewLogin?(session: BrokerSession): Promise<BrokerToken>;
	/** Everything between two days (inclusive), as statement rows, reporting as it goes. Throws `BrokerError`. */
	read(
		session: BrokerSession,
		span: { from: string; to: string },
		report: ReportProgress,
	): Promise<BrokerRead>;
	/** The broker's ledger rules: sure, or a question. */
	classifyLedger: Classify<LedgerLine>;
}

/** The broker said no. `login` means the token or the key is no longer good: log in again. */
export class BrokerError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code: string | null,
		readonly login: boolean,
	) {
		super(message);
		this.name = "BrokerError";
	}
}
