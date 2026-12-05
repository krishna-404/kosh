import type { DhanTradeJson } from "@connected-repo/broker-parsers/dhan/api";
import {
	dhanSymbols,
	normaliseDhanHoldings,
	normaliseDhanLedger,
	normaliseDhanTrades,
} from "@connected-repo/broker-parsers/dhan/api";
import { classifyDhanLedgerLine } from "@connected-repo/broker-parsers/dhan/ledger-classifier";
import { joinLedgers, windows } from "../../lib/windows.connections";
import type { BrokerConnector } from "../broker.connector";
import {
	consumeConsent,
	dhanLoginUrl,
	generateConsent,
	getHoldings,
	getLedger,
	getTrades,
	renewToken,
} from "./dhan.client";

/**
 * Dhan (DhanHQ v2), behind the `BrokerConnector` interface. The calls are in
 * `dhan.client.ts`; turning Dhan's answers into statement rows is in
 * `@connected-repo/broker-parsers/dhan/api` (pure, tested on Dhan's real
 * shapes); this file only puts the two together.
 */

/**
 * Dhan's statements are read a year at a time. (One call covered eleven
 * years of a real account's ledger in under 5 s; a year keeps each answer
 * small for a busy account. Trades come 20 to a page within a window.)
 */
const WINDOW_DAYS = 365;

export const dhanConnector: BrokerConnector = {
	broker: "dhan",
	name: "Dhan",
	// Dhan opened to customers in 2021; nothing is older.
	earliest: "2020-01-01",

	async startLogin(app) {
		const consentId = await generateConsent(app);
		return { consentId, loginUrl: dhanLoginUrl(consentId) };
	},

	finishLogin: (app, tokenId) => consumeConsent(app, tokenId),

	renewLogin: (session) => renewToken(session.clientId, session.accessToken),

	async read({ clientId, accessToken }, { from, to }, report) {
		const spans = windows(from, to, WINDOW_DAYS);
		const windowOf = (i: number) => ({
			...(spans[i] as { from: string; to: string }),
			index: i + 1,
			count: spans.length,
		});

		// Holdings first: they name each security id's trading symbol.
		await report({ step: "holdings", window: null, found: 0 });
		const holdingsJson = await getHoldings(clientId, accessToken);
		await report({
			step: "holdings",
			window: null,
			found: holdingsJson.length,
		});

		const tradesJson: DhanTradeJson[] = [];
		for (const [i, span] of spans.entries()) {
			const before: number = tradesJson.length;
			await report({ step: "trades", window: windowOf(i), found: before });
			tradesJson.push(
				...(await getTrades(clientId, accessToken, span.from, span.to, (n) =>
					report({ step: "trades", window: windowOf(i), found: before + n }),
				)),
			);
		}

		const ledgerJson = [];
		const ledgerParts = [];
		for (const [i, span] of spans.entries()) {
			await report({
				step: "ledger",
				window: windowOf(i),
				found: ledgerJson.length,
			});
			const lines = await getLedger(clientId, accessToken, span.from, span.to);
			ledgerJson.push(...lines);
			ledgerParts.push(normaliseDhanLedger(lines));
		}
		await report({ step: "ledger", window: null, found: ledgerJson.length });

		return {
			holdings: {
				parsed: normaliseDhanHoldings(holdingsJson, to),
				raw: { endpoint: "/v2/holdings", asOf: to, holdings: holdingsJson },
				fileName: `Dhan holdings ${to}.json`,
			},
			trades: {
				parsed: normaliseDhanTrades(tradesJson, dhanSymbols(holdingsJson)),
				raw: { endpoint: "/v2/trades", from, to, trades: tradesJson },
				fileName: `Dhan trades ${from} to ${to}.json`,
			},
			ledger: {
				parsed: joinLedgers(ledgerParts),
				raw: { endpoint: "/v2/ledger", from, to, ledger: ledgerJson },
				fileName: `Dhan ledger ${from} to ${to}.json`,
			},
		};
	},

	classifyLedger(line) {
		const guess = classifyDhanLedgerLine(line);
		// Kosh classifies only what it is sure of; the rest becomes a question.
		return {
			classification: guess.confidence === "high" ? guess.classification : null,
			rule: guess.rule,
		};
	},
};
