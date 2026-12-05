import { requestContext } from "@backend/lib/request-context";
import { loadAccess } from "@backend/modules/portfolio/services/access.portfolio.service";
import { listQuestions } from "@backend/modules/questions/questions.service";
import { readObjects } from "./sql.superadmin_mcp.service";

/**
 * The superadmin MCP's ready-made lookups: the questions that come up when
 * something looks wrong for one family. Each names its columns — no secret
 * column is ever selected — and runs through the same read-only path as free
 * SQL.
 */

/** People, holders and accounts whose name, email, label, client id or id contains `text`. */
export async function find(text: string) {
	const like = `%${text.trim()}%`;
	const [users, persons, accounts] = await Promise.all([
		readObjects(
			`SELECT id, name, email, email_verified, phone_number, created_at FROM users
			 WHERE email ILIKE $1 OR name ILIKE $1 OR phone_number ILIKE $1 OR id::text = $2
			 ORDER BY created_at DESC`,
			[like, text.trim()],
			50,
		),
		readObjects(
			`SELECT id, display_name, kind, linked_user_id, created_at FROM persons
			 WHERE display_name ILIKE $1 OR id = $2 ORDER BY created_at DESC`,
			[like, text.trim()],
			50,
		),
		readObjects(
			`SELECT a.id, a.label, a.broker, a.broker_name, a.person_id, p.display_name AS holder,
			        c.client_id, a.closed_at, a.created_at
			 FROM broker_accounts a
			 JOIN persons p ON p.id = a.person_id
			 LEFT JOIN broker_connections c ON c.account_id = a.id AND c.disconnected_at IS NULL
			 WHERE a.label ILIKE $1 OR a.id = $2 OR c.client_id = $2 OR p.display_name ILIKE $1
			 ORDER BY a.created_at DESC`,
			[like, text.trim()],
			50,
		),
	]);
	return { users, persons, accounts };
}

/** Everything about one account: who sees it, its connection, what is in it, and its open questions as its owner sees them. */
export async function account(accountId: string) {
	const [row] = await readObjects(
		`SELECT a.*, p.display_name AS holder, p.linked_user_id AS holder_user_id
		 FROM broker_accounts a JOIN persons p ON p.id = a.person_id WHERE a.id = $1`,
		[accountId],
		1,
	);
	if (!row) return { found: false as const };

	const [grants, connection, counts, batches, holdings] = await Promise.all([
		readObjects(
			`SELECT g.id, g.level, CASE WHEN g.account_id IS NULL THEN 'holder' ELSE 'account' END AS on_what,
			        g.user_id, u.email, u.name, g.invited_email, g.created_at, g.expires_at
			 FROM access_grants g LEFT JOIN users u ON u.id = g.user_id
			 WHERE g.revoked_at IS NULL AND (g.account_id = $1 OR g.person_id = $2)
			 ORDER BY g.created_at`,
			[accountId, row.person_id],
		),
		readObjects(
			`SELECT broker, client_id, api_key_ending, app_saved_at, logged_in_as, token_expires_at,
			        logged_in_by_user_id, syncing_since, sync_progress, last_sync_at, last_sync,
			        synced_through, disconnected_at, created_at
			 FROM broker_connections WHERE account_id = $1 ORDER BY created_at DESC`,
			[accountId],
			5,
		),
		readObjects(
			`SELECT
			   (SELECT count(*) FROM trades WHERE account_id = $1 AND is_live) AS trades,
			   (SELECT min(trade_date) FROM trades WHERE account_id = $1 AND is_live) AS first_trade,
			   (SELECT max(trade_date) FROM trades WHERE account_id = $1 AND is_live) AS last_trade,
			   (SELECT count(*) FROM raw_trades WHERE account_id = $1 AND is_live AND isin IS NULL) AS trades_without_isin,
			   (SELECT count(*) FROM raw_ledger_lines WHERE account_id = $1 AND is_live) AS ledger_lines,
			   (SELECT count(*) FROM cash_flows WHERE account_id = $1) AS cash_flows,
			   (SELECT count(*) FROM raw_share_credits WHERE account_id = $1 AND is_live) AS share_credits,
			   (SELECT count(*) FROM dividends WHERE account_id = $1) AS dividends`,
			[accountId],
			1,
		),
		readObjects(
			`SELECT id, kind, source_tool, status, file_name, span_from, span_to, stats, applied_at,
			        superseded_by_batch_id, retraction_event_id, created_at
			 FROM import_batches WHERE account_id = $1 ORDER BY created_at DESC`,
			[accountId],
			20,
		),
		readObjects(
			`SELECT as_of, isin, broker_symbol, quantity, avg_price FROM raw_holdings_snapshots
			 WHERE account_id = $1 AND is_live
			   AND as_of = (SELECT max(as_of) FROM raw_holdings_snapshots WHERE account_id = $1 AND is_live)
			 ORDER BY broker_symbol`,
			[accountId],
		),
	]);

	return {
		found: true as const,
		account: row,
		grants,
		connections: connection,
		counts: counts[0] ?? null,
		recentBatches: batches,
		latestHoldings: holdings,
		questions: await questionsAsOwner(accountId, grants),
	};
}

/** The account's questions, exactly as an owner of it is shown them. */
async function questionsAsOwner(
	accountId: string,
	grants: Record<string, unknown>[],
) {
	const owner = grants.find(
		(g) => g.level === "owner" && typeof g.user_id === "string",
	);
	if (!owner) return { asUser: null, questions: [] };
	const access = await loadAccess({
		id: owner.user_id as string,
		email: typeof owner.email === "string" ? owner.email : null,
	});
	const questions = await requestContext.run(access, () =>
		listQuestions({ accountId }),
	);
	return { asUser: owner.email ?? owner.user_id, questions };
}

/** A share or fund by ISIN, symbol, name or alias: what Kosh knows of it, and who holds it. */
export async function instrument(text: string) {
	const like = `%${text.trim()}%`;
	const instruments = await readObjects(
		`SELECT DISTINCT i.* FROM instruments i
		 LEFT JOIN instrument_aliases a ON a.instrument_id = i.id
		 WHERE i.id = $2 OR i.isin = upper($2) OR i.symbol_canonical ILIKE $1 OR i.name ILIKE $1
		    OR a.alias ILIKE $1 OR left(i.isin, 9) = left(upper($2), 9)
		 ORDER BY i.symbol_canonical`,
		[like, text.trim()],
		20,
	);
	const ids = instruments.map((i) => i.id);
	if (ids.length === 0) return { instruments: [] };
	const [aliases, actions, holders, bars] = await Promise.all([
		readObjects(
			"SELECT instrument_id, alias, alias_kind, broker, valid_from, valid_to FROM instrument_aliases WHERE instrument_id = ANY($1)",
			[ids],
		),
		readObjects(
			`SELECT c.instrument_id, c.id, c.action_type, c.ex_date, c.record_date, c.quantity_factor,
			        c.amount_per_share, c.raw_text, c.confidence, c.source, c.account_id, c.state, c.state_reason,
			        c.confirmations, c.counterpart_instrument_id, c.cost_fraction, c.reviewed_at, c.review_note
			 FROM corporate_actions c WHERE c.instrument_id = ANY($1) OR c.counterpart_instrument_id = ANY($1)
			 ORDER BY c.ex_date DESC`,
			[ids],
		),
		readObjects(
			`SELECT t.instrument_id, t.account_id, a.label,
			        sum(CASE WHEN t.side = 'buy' THEN t.quantity ELSE -t.quantity END) AS net_traded,
			        min(t.trade_date) AS first_trade, max(t.trade_date) AS last_trade, count(*) AS trades
			 FROM trades t JOIN broker_accounts a ON a.id = t.account_id
			 WHERE t.is_live AND t.instrument_id = ANY($1)
			 GROUP BY t.instrument_id, t.account_id, a.label`,
			[ids],
		),
		readObjects(
			`SELECT instrument_id, count(*) AS bars, min(bar_date) AS first, max(bar_date) AS last
			 FROM price_bars WHERE instrument_id = ANY($1) GROUP BY instrument_id`,
			[ids],
		),
	]);
	return {
		instruments,
		aliases,
		corporateActions: actions,
		holders,
		prices: bars,
	};
}

/** How the market-data sync is doing: its state, and what it fetched lately from each source. */
export async function market() {
	const [state, sources, failures] = await Promise.all([
		readObjects("SELECT * FROM market_state", [], 5),
		readObjects(
			`SELECT source, count(*) AS files, min(key) AS first_key, max(key) AS last_key,
			        max(fetched_at) AS last_fetched_at,
			        count(*) FILTER (WHERE status <> 'ok') AS not_ok
			 FROM provider_payloads GROUP BY source ORDER BY source`,
		),
		readObjects(
			`SELECT source, key, status, url, fetched_at FROM provider_payloads
			 WHERE status <> 'ok' ORDER BY fetched_at DESC`,
			[],
			30,
		),
	]);
	return { state, sources, recentFailures: failures };
}

/**
 * Corporate actions waiting for a superadmin (or in another state), newest
 * first, with the sources that agree and how many accounts traded the share.
 */
export async function reviewQueue(state: string, limit: number) {
	return readObjects(
		`SELECT c.id, i.symbol_canonical AS symbol, i.isin, c.action_type, c.ex_date, c.quantity_factor,
		        c.amount_per_share, c.raw_text, c.source, c.state, c.state_reason, c.confirmations,
		        cp.symbol_canonical AS counterpart, c.cost_fraction, c.reviewed_at, c.review_note,
		        (SELECT count(DISTINCT t.account_id) FROM trades t WHERE t.is_live AND t.instrument_id = c.instrument_id) AS accounts_traded
		 FROM corporate_actions c
		 JOIN instruments i ON i.id = c.instrument_id
		 LEFT JOIN instruments cp ON cp.id = c.counterpart_instrument_id
		 WHERE ($1 = 'all' OR c.state = $1) AND ($1 <> 'review' OR c.action_type <> 'dividend')
		 ORDER BY c.ex_date DESC`,
		[state],
		limit,
	);
}
