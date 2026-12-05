import { db } from "@backend/db/db";
import { logger } from "@backend/utils/logger.utils";
import { ulid } from "ulid";

/**
 * Repair: instruments that are one share, folded into one.
 *
 * Before ISINs were grouped on the way in (`resolve.instruments.service.ts`),
 * a broker that named one share by two numbers left two instruments — one
 * bought, the other sold short. Two instruments are one share when they sit
 * on the same share line (a face-value change moves only the serial) or a
 * broker files both under one security number. The one with the newest
 * number survives; everything that pointed at the other moves to it, and the
 * other's number becomes an `old_isin` alias.
 *
 * A system job, idempotent: the market sync runs it before anything else.
 * Returns how many instruments were folded away.
 */
export async function mergeDuplicateInstruments(): Promise<number> {
	const groups = await db.$query<{ ids: string[] }>`
		SELECT array_agg(id ORDER BY substring(isin, 10, 2) DESC, created_at) AS ids
		FROM instruments
		WHERE isin ~ '^INE[A-Z0-9]{4}01[0-9]{3}$' AND slug IS NULL
		GROUP BY left(isin, 9) HAVING count(*) > 1
		UNION ALL
		SELECT array_agg(DISTINCT a.instrument_id) AS ids
		FROM instrument_aliases a JOIN instruments i ON i.id = a.instrument_id AND i.slug IS NULL
		WHERE a.alias_kind = 'broker_security_id'
		GROUP BY a.alias HAVING count(DISTINCT a.instrument_id) > 1`;

	let folded = 0;
	const gone = new Set<string>();
	for (const { ids } of groups.rows) {
		const live = ids.filter((id) => !gone.has(id));
		const [survivor, ...others] = live;
		if (!survivor) continue;
		for (const other of others) {
			await fold(survivor, other);
			gone.add(other);
			folded++;
		}
	}
	return folded;
}

async function fold(survivorId: string, otherId: string): Promise<void> {
	await db.$transaction(async () => {
		const [survivor, other] = await Promise.all([
			db.instruments.find(survivorId).select("id", "isin", "trackedSince"),
			db.instruments
				.find(otherId)
				.select("id", "isin", "trackedSince", "symbolCanonical"),
		]);
		const accounts = (
			await db.$query<{ account_id: string }>`
				SELECT DISTINCT account_id FROM trades WHERE instrument_id IN (${survivorId}, ${otherId})`
		).rows.map((r) => r.account_id);

		await db.$query`UPDATE trades SET instrument_id = ${survivorId} WHERE instrument_id = ${otherId}`;

		// The same announcement fetched for both: keep the survivor's, move what rested on the other's.
		const twins = await db.$query<{ other_id: string; survivor_id: string }>`
			SELECT o.id AS other_id, s.id AS survivor_id
			FROM corporate_actions o JOIN corporate_actions s
				ON s.instrument_id = ${survivorId} AND s.ex_date = o.ex_date AND s.action_type = o.action_type
				AND md5(s.raw_text) = md5(o.raw_text) AND s.source = o.source
			WHERE o.instrument_id = ${otherId}`;
		for (const { other_id, survivor_id } of twins.rows) {
			// Kosh's own working is redone from the merged holding; a person's answer moves where it can.
			await db.$query`UPDATE dividends SET is_live = false WHERE corporate_action_id = ${other_id} AND state = 'expected'`;
			await db.$query`
				UPDATE dividends d SET corporate_action_id = ${survivor_id}
				WHERE d.corporate_action_id = ${other_id}
					AND (NOT d.is_live OR NOT EXISTS (
						SELECT 1 FROM dividends x WHERE x.corporate_action_id = ${survivor_id} AND x.account_id = d.account_id AND x.is_live))`;
			const stuck =
				await db.$query`UPDATE dividends SET is_live = false WHERE corporate_action_id = ${other_id} AND is_live`;
			if ((stuck.rowCount ?? 0) > 0)
				logger.warn(
					{ other_id, survivor_id, count: stuck.rowCount },
					"Folding instruments: answered dividends on both halves; kept the survivor's",
				);
			await db.$query`UPDATE dividends SET corporate_action_id = ${survivor_id} WHERE corporate_action_id = ${other_id}`;
			await db.$query`
				UPDATE corporate_action_applications SET corporate_action_id = ${survivor_id}
				WHERE corporate_action_id = ${other_id}`;
			await db.$query`DELETE FROM corporate_actions WHERE id = ${other_id}`;
		}
		await db.$query`UPDATE corporate_actions SET instrument_id = ${survivorId} WHERE instrument_id = ${otherId}`;
		await db.$query`UPDATE corporate_actions SET counterpart_instrument_id = ${survivorId} WHERE counterpart_instrument_id = ${otherId}`;
		await db.$query`UPDATE corporate_action_applications SET instrument_id = ${survivorId} WHERE instrument_id = ${otherId}`;
		await db.$query`UPDATE dividends SET instrument_id = ${survivorId} WHERE instrument_id = ${otherId}`;

		await db.$query`
			INSERT INTO price_bars (instrument_id, resolution, bar_date, close, source)
			SELECT ${survivorId}, resolution, bar_date, close, source FROM price_bars WHERE instrument_id = ${otherId}
			ON CONFLICT DO NOTHING`;
		await db.$query`DELETE FROM price_bars WHERE instrument_id = ${otherId}`;

		await db.$query`UPDATE instrument_aliases SET instrument_id = ${survivorId} WHERE instrument_id = ${otherId}`;
		if (other.isin && other.isin !== survivor.isin)
			await db.$query`
				INSERT INTO instrument_aliases (id, instrument_id, alias, alias_kind, valid_from, valid_to, created_at, updated_at)
				SELECT ${ulid()}, ${survivorId}, ${other.isin}, 'old_isin', NULL, NULL, now(), now()
				WHERE NOT EXISTS (
					SELECT 1 FROM instrument_aliases WHERE instrument_id = ${survivorId} AND alias_kind = 'old_isin' AND alias = ${other.isin})`;

		// Prices are gone through again from the earlier start; the files are already held.
		const since =
			[survivor.trackedSince, other.trackedSince]
				.filter((d): d is string => d !== null)
				.sort()[0] ?? null;
		await db.instruments
			.where({ id: survivorId })
			.update({ trackedSince: since, pricedFrom: null, pricedThrough: null });
		await db.instruments.where({ id: otherId }).delete();

		if (accounts.length > 0)
			await db.brokerAccounts
				.where({ id: { in: accounts } })
				.increment("ledgerVersion");
		logger.info(
			{
				survivor: survivor.isin,
				folded: other.isin,
				symbol: other.symbolCanonical,
				accounts: accounts.length,
			},
			"Folded two instruments that are one share",
		);
	});
}
