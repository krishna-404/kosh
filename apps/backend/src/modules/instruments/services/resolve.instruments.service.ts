import { db } from "@backend/db/db";
import type { Broker } from "@connected-repo/zod-schemas/enums.zod";
import { findInstrumentsByIsin, shareLineOf } from "./isin.instruments.service";

/**
 * The instrument behind each ISIN a statement or a broker's API named,
 * creating what is new — one instrument per share, however many numbers it
 * arrives under.
 *
 * Brokers do not always agree with themselves: Dhan's history named Bajaj
 * Finserv's buys INE918I01026 and its sale INE918I01018 (its number before a
 * face-value change), both under Dhan's security 16675. Taken one ISIN at a
 * time that is two shares, one bought and one sold short. So new ISINs are
 * grouped first: on the same share line (a face-value change moves only the
 * serial), or under the same broker security number, they are one share —
 * named by its newest ISIN, the others kept as `old_isin` aliases.
 */

interface NamedRow {
	isin: string | null;
	symbol: string;
	exchange: string | null;
	brokerSecurityId?: string | null;
}

const serialOf = (isin: string) => Number(isin.slice(9, 11));

/** Brokers whose own names for a share are worth remembering. */
const isAliasBroker = (
	broker: string,
): broker is Extract<Broker, "zerodha" | "dhan"> =>
	broker === "zerodha" || broker === "dhan";

export async function resolveInstruments(
	rows: readonly NamedRow[],
	broker: string,
): Promise<Map<string, string>> {
	const first = new Map<string, NamedRow>();
	for (const row of rows)
		if (row.isin && !first.has(row.isin)) first.set(row.isin, row);
	const isins = [...first.keys()];
	if (isins.length === 0) return new Map();

	// Known by its number, a number it had, or its share line.
	const idByIsin = await findInstrumentsByIsin(isins);

	// Known by the broker's own number for it.
	const sidOf = (isin: string) => first.get(isin)?.brokerSecurityId ?? null;
	const sids = [
		...new Set(
			isins.filter((i) => !idByIsin.has(i)).flatMap((i) => sidOf(i) ?? []),
		),
	];
	if (sids.length > 0) {
		const known = new Map(
			(
				await db.instrumentAliases
					.where({ aliasKind: "broker_security_id", alias: { in: sids } })
					.select("alias", "instrumentId")
			).map((a) => [a.alias, a.instrumentId]),
		);
		for (const isin of isins) {
			const id = known.get(sidOf(isin) ?? "");
			if (!idByIsin.has(isin) && id) idByIsin.set(isin, id);
		}
	}

	// What is left is new: one instrument per group of numbers that are one share.
	const missing = isins.filter((isin) => !idByIsin.has(isin));
	const groups = new Map<string, string[]>();
	for (const isin of missing) {
		const key =
			shareLineOf(isin) ??
			// No share line (funds, bonds): only the broker's number can join two ISINs.
			sidOf(isin) ??
			isin;
		const sid = sidOf(isin);
		const joined = sid
			? [...groups.entries()].find(([, list]) =>
					list.some((other) => sidOf(other) === sid),
				)?.[0]
			: undefined;
		const at = joined ?? key;
		groups.set(at, [...(groups.get(at) ?? []), isin]);
	}
	for (const group of groups.values()) {
		const newest = [...group].sort((a, b) =>
			shareLineOf(a) && shareLineOf(b) ? serialOf(b) - serialOf(a) : 0,
		)[0] as string;
		const seen = first.get(newest) as NamedRow;
		const created = await db.instruments
			.create({
				kind: "equity",
				isin: newest,
				symbolCanonical: seen.symbol,
				name: seen.symbol,
				currency: "INR",
				exchangeCalendar:
					seen.exchange === "NSE" || seen.exchange === "BSE"
						? seen.exchange
						: null,
			})
			.select("id");
		for (const isin of group) idByIsin.set(isin, created.id);
		const older = group.filter((isin) => isin !== newest);
		if (older.length > 0)
			await db.instrumentAliases.createMany(
				older.map((alias) => ({
					instrumentId: created.id,
					aliasKind: "old_isin" as const,
					alias,
				})),
			);
	}

	await rememberBrokerNames(first, idByIsin, broker);
	return idByIsin;
}

/** The symbol and the security number each broker uses for a share, once each. */
async function rememberBrokerNames(
	first: ReadonlyMap<string, NamedRow>,
	idByIsin: ReadonlyMap<string, string>,
	broker: string,
): Promise<void> {
	if (!isAliasBroker(broker)) return;
	const brokerEnum = broker;
	const ids = [...new Set(idByIsin.values())];
	const have = new Set(
		(
			await db.instrumentAliases
				.where({
					OR: [
						{
							instrumentId: { in: ids },
							aliasKind: "broker_symbol",
							broker: brokerEnum,
						},
						{
							aliasKind: "broker_security_id",
							alias: {
								in: [...first.values()].flatMap(
									(r) => r.brokerSecurityId ?? [],
								),
							},
						},
					],
				})
				.select("aliasKind", "alias", "instrumentId")
		).map((a) =>
			a.aliasKind === "broker_security_id"
				? `sid:${a.alias}`
				: `${a.instrumentId}:${a.alias}`,
		),
	);
	const wanted: {
		instrumentId: string;
		alias: string;
		aliasKind: "broker_symbol" | "broker_security_id";
	}[] = [];
	for (const [isin, row] of first) {
		const instrumentId = idByIsin.get(isin);
		if (!instrumentId) continue;
		if (!have.has(`${instrumentId}:${row.symbol}`)) {
			have.add(`${instrumentId}:${row.symbol}`);
			wanted.push({
				instrumentId,
				alias: row.symbol,
				aliasKind: "broker_symbol",
			});
		}
		const sid = row.brokerSecurityId;
		if (sid && !have.has(`sid:${sid}`)) {
			have.add(`sid:${sid}`);
			wanted.push({
				instrumentId,
				alias: sid,
				aliasKind: "broker_security_id",
			});
		}
	}
	for (let i = 0; i < wanted.length; i += 500)
		await db.instrumentAliases.createMany(
			wanted.slice(i, i + 500).map((a) => ({ ...a, broker: brokerEnum })),
		);
}
