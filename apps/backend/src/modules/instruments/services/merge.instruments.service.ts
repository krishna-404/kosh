import { db } from "@backend/db/db";
import { logger } from "@backend/utils/logger.utils";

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
	const groups = [
		...(await onOneShareLine()),
		...(await underOneSecurityNumber()),
	];

	let folded = 0;
	const gone = new Set<string>();
	for (const ids of groups) {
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

/** An Indian equity ISIN: issuer, `01` for equity shares, then a serial and the check digit. */
const EQUITY_ISIN = /^INE[A-Z0-9]{4}01[0-9]{3}$/;

/**
 * Instruments on one share line (the first nine characters: issuer and
 * kind); each group newest serial first, then oldest record first.
 */
async function onOneShareLine(): Promise<string[][]> {
	const shares = await db.instruments
		.where({ slug: null, isin: { startsWithSensitive: "INE" } })
		.select("id", "isin", "createdAt");
	const lines = new Map<string, typeof shares>();
	for (const share of shares) {
		if (!share.isin || !EQUITY_ISIN.test(share.isin)) continue;
		const line = share.isin.slice(0, 9);
		lines.set(line, [...(lines.get(line) ?? []), share]);
	}
	return [...lines.values()]
		.filter((line) => line.length > 1)
		.map((line) =>
			line
				.sort(
					(a, b) =>
						(b.isin ?? "")
							.slice(9, 11)
							.localeCompare((a.isin ?? "").slice(9, 11)) ||
						a.createdAt - b.createdAt,
				)
				.map((share) => share.id),
		);
}

/** Instruments a broker files under one security number; each group oldest id first. */
async function underOneSecurityNumber(): Promise<string[][]> {
	const aliases = await db.instrumentAliases
		.where({
			aliasKind: "broker_security_id",
			instrumentId: { in: db.instruments.where({ slug: null }).select("id") },
		})
		.select("alias", "instrumentId");
	const byNumber = new Map<string, Set<string>>();
	for (const a of aliases)
		byNumber.set(
			a.alias,
			(byNumber.get(a.alias) ?? new Set()).add(a.instrumentId),
		);
	return [...byNumber.values()]
		.filter((ids) => ids.size > 1)
		.map((ids) => [...ids].sort());
}

async function fold(survivorId: string, otherId: string): Promise<void> {
	await db.$transaction(async () => {
		const [survivor, other] = await Promise.all([
			db.instruments.find(survivorId).select("id", "isin", "trackedSince"),
			db.instruments
				.find(otherId)
				.select("id", "isin", "trackedSince", "symbolCanonical"),
		]);
		// A system job: every account's rows, whoever's request this runs in.
		const trades = db.trades.unscope("default");
		const dividends = db.dividends.unscope("default");
		const applications = db.corporateActionApplications.unscope("default");
		const moved = { instrumentId: survivorId };

		const accounts = await trades
			.where({ instrumentId: { in: [survivorId, otherId] } })
			.distinct()
			.pluck("accountId");
		await trades.where({ instrumentId: otherId }).update(moved);

		// The same announcement fetched for both: keep the survivor's, move what rested on the other's.
		for (const [otherActionId, survivorActionId] of await twinActions(
			survivorId,
			otherId,
		)) {
			const onOther = dividends.where({ corporateActionId: otherActionId });
			const toSurvivor = { corporateActionId: survivorActionId };
			// Kosh's own working is redone from the merged holding; a person's answer moves where it can.
			await onOther.where({ state: "expected" }).update({ isLive: false });
			const answered = await dividends
				.where({ corporateActionId: survivorActionId, isLive: true })
				.pluck("accountId");
			await onOther
				.whereOneOf({ isLive: false }, { accountId: { notIn: answered } })
				.update(toSurvivor);
			const stuck = await onOther
				.where({ isLive: true })
				.update({ isLive: false });
			if (stuck > 0)
				logger.warn(
					{ otherActionId, survivorActionId, count: stuck },
					"Folding instruments: answered dividends on both halves; kept the survivor's",
				);
			await onOther.update(toSurvivor);
			await applications
				.where({ corporateActionId: otherActionId })
				.update(toSurvivor);
			await db.corporateActions.find(otherActionId).delete();
		}
		await db.corporateActions.where({ instrumentId: otherId }).update(moved);
		await db.corporateActions
			.where({ counterpartInstrumentId: otherId })
			.update({ counterpartInstrumentId: survivorId });
		await applications.where({ instrumentId: otherId }).update(moved);
		await dividends.where({ instrumentId: otherId }).update(moved);

		// Closes the survivor lacks come from the other; the same day's close is the same close.
		const bars = await db.priceBars
			.where({ instrumentId: otherId })
			.select("resolution", "barDate", "close", "source");
		for (let i = 0; i < bars.length; i += 1000)
			await db.priceBars
				.createMany(bars.slice(i, i + 1000).map((b) => ({ ...b, ...moved })))
				.onConflictDoNothing()
				.pluck("barDate");
		await db.priceBars.where({ instrumentId: otherId }).delete();

		await db.instrumentAliases.where({ instrumentId: otherId }).update(moved);
		// A sector compared with the other is compared with the survivor.
		await db.sectorIndices.where({ instrumentId: otherId }).update(moved);
		if (other.isin && other.isin !== survivor.isin) {
			const oldIsin = {
				instrumentId: survivorId,
				alias: other.isin,
				aliasKind: "old_isin" as const,
			};
			if (!(await db.instrumentAliases.where(oldIsin).exists()))
				await db.instrumentAliases.create(oldIsin);
		}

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

/** The other's corporate actions that are the survivor's too (same day, kind, text and source), as [other's id, survivor's id]. */
async function twinActions(
	survivorId: string,
	otherId: string,
): Promise<[string, string][]> {
	const actions = await db.corporateActions
		.where({ instrumentId: { in: [survivorId, otherId] } })
		.select("id", "instrumentId", "exDate", "actionType", "rawText", "source");
	const keyOf = (a: (typeof actions)[number]) =>
		`${a.exDate}|${a.actionType}|${a.source}|${a.rawText}`;
	const survivors = new Map(
		actions
			.filter((a) => a.instrumentId === survivorId)
			.map((a) => [keyOf(a), a.id]),
	);
	return actions.flatMap((a) => {
		const twin =
			a.instrumentId === otherId ? survivors.get(keyOf(a)) : undefined;
		return twin ? [[a.id, twin] as [string, string]] : [];
	});
}
