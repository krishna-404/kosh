import { change } from "../db_script";

// Shares a broker credited without a trade are kept as evidence (a merger's
// new shares, a bonus) since 0024. A connection that synced before then read
// its credits, counted them in `last_sync.skipped.SHARE_CREDIT`, and kept
// none — and a sync only reads from where the last one ended. Such a
// connection reads its whole history once more on its next sync: what is in
// already is recognised and skipped, and the credits are kept this time.
// Forward-only; it changes no figure.
change(async (db, up) => {
	if (!up) return;
	await db.adapter.query(`
		UPDATE broker_connections c SET synced_through = NULL
		WHERE c.synced_through IS NOT NULL
			AND coalesce((c.last_sync->'skipped'->>'SHARE_CREDIT')::int, 0) > 0
			AND NOT EXISTS (SELECT 1 FROM raw_share_credits s WHERE s.account_id = c.account_id)`);
});
