import { db } from "@backend/db/db";
import {
	DHAN_SCRIP_MASTER_URL,
	parseDhanScrips,
	type Scrip,
} from "@connected-repo/broker-parsers/dhan/scrips";
import { companyName } from "../lib/bhavcopy.market";
import { fetchMarketFile } from "./fetcher.market";

// Every listed share's name and numbers, from Dhan's public list (NSE and
// BSE alike). NSE's daily file names what trades on NSE; this names the
// rest — a share listed only on BSE — and knows companies nobody holds yet,
// for a superadmin entering a merger. A system job; only the shares and ETFs
// are kept, about a megabyte.

const SOURCE = "dhan_scrips";
const KEY = "equity";
const REFETCH_AFTER_MS = 7 * 86_400_000;
const RETRY_AFTER_MS = 20 * 3_600_000;

let cached: { fetchedAt: number; scrips: Scrip[] } | null = null;

let failedAt = 0;

/**
 * Fetch the list when the one held is a week old. A failed try keeps the
 * list held, stores nothing, and is not tried again for a day.
 */
export async function syncScripList(problems: string[]): Promise<void> {
	if (Date.now() - failedAt < RETRY_AFTER_MS) return;
	const held = await db.providerPayloads
		.where({ source: SOURCE, key: KEY })
		.select("fetchedAt")
		.takeOptional();
	if (held && Date.now() - held.fetchedAt < REFETCH_AFTER_MS) return;
	const failed = (problem: string) => {
		problems.push(problem);
		failedAt = Date.now();
	};
	try {
		const file = await fetchMarketFile(DHAN_SCRIP_MASTER_URL);
		if (file.status !== 200)
			return failed(`Dhan answered ${file.status} for its list of shares`);
		const scrips = parseDhanScrips(file.bytes.toString("utf8"));
		if (scrips.length < 1000)
			return failed(
				`Dhan's list of shares had only ${scrips.length} shares; kept the one held`,
			);
		const content = Buffer.from(JSON.stringify(scrips));
		const data = {
			url: DHAN_SCRIP_MASTER_URL,
			status: "ok",
			sizeBytes: content.length,
			content,
			fetchedAt: Date.now(),
		};
		const kept = await db.providerPayloads
			.where({ source: SOURCE, key: KEY })
			.update(data);
		if (kept === 0)
			await db.providerPayloads.create({ source: SOURCE, key: KEY, ...data });
		cached = null;
	} catch (error) {
		failed(
			`Could not read Dhan's list of shares: ${error instanceof Error ? error.message : error}`,
		);
	}
}

/** The list held, read once per fetch. */
async function loadScrips(): Promise<Scrip[]> {
	const held = await db.providerPayloads
		.where({ source: SOURCE, key: KEY })
		.select("fetchedAt")
		.takeOptional();
	if (!held) return [];
	if (cached?.fetchedAt === held.fetchedAt) return cached.scrips;
	const row = await db.providerPayloads
		.where({ source: SOURCE, key: KEY })
		.select("content")
		.take();
	const scrips: Scrip[] = row.content
		? JSON.parse(Buffer.from(row.content).toString("utf8"))
		: [];
	cached = { fetchedAt: held.fetchedAt, scrips };
	return scrips;
}

/** A company's name as a person writes it: BSE's own casing where there is one, else NSE's tidied. */
const nameOf = (rows: Scrip[]): string | null => {
	const bse = rows.find(
		(r) => r.exchange === "BSE" && r.name !== r.name.toUpperCase(),
	);
	if (bse) return bse.name.replace(/\bLimited\b/g, "Ltd");
	const any = rows[0];
	return any ? companyName(any.name) : null;
};

/**
 * Name the shares nobody has named: still called by the symbol a statement
 * gave them, or by their ISIN. NSE's daily file runs first and names what
 * trades there; this fills in the rest. Returns how many were named.
 */
export async function nameFromScrips(): Promise<number> {
	const scrips = await loadScrips();
	if (scrips.length === 0) return 0;
	const unnamed = await db.instruments
		.where({ slug: null, isin: { not: null } })
		.whereOneOf(
			{ name: (q) => q.ref("symbolCanonical") },
			{ name: (q) => q.ref("isin") },
		)
		.select("id", "isin", "name", "symbolCanonical");
	const byIsin = new Map<string, Scrip[]>();
	for (const s of scrips)
		byIsin.set(s.isin, [...(byIsin.get(s.isin) ?? []), s]);
	let named = 0;
	for (const i of unnamed) {
		const rows = byIsin.get(i.isin as string) ?? [];
		const name = nameOf(rows);
		if (!name || name === i.name) continue;
		const symbol =
			i.symbolCanonical === i.isin || i.symbolCanonical === "?"
				? (rows[0]?.symbol ?? i.symbolCanonical)
				: i.symbolCanonical;
		await db.instruments
			.where({ id: i.id })
			.update({ name, symbolCanonical: symbol });
		named++;
	}
	return named;
}

interface ListedShare {
	isin: string;
	symbol: string;
	name: string;
	exchanges: ("NSE" | "BSE")[];
}

/** Listed shares matching a symbol, a name or an ISIN — whether or not anyone holds them. */
export async function searchListed(
	text: string,
	limit = 20,
): Promise<ListedShare[]> {
	const needle = text.trim().toLowerCase();
	if (needle.length < 2) return [];
	const byIsin = new Map<string, Scrip[]>();
	for (const s of await loadScrips())
		if (
			s.isin.toLowerCase() === needle ||
			s.symbol.toLowerCase().includes(needle) ||
			s.name.toLowerCase().includes(needle)
		)
			byIsin.set(s.isin, [...(byIsin.get(s.isin) ?? []), s]);
	return [...byIsin.entries()].slice(0, limit).map(([isin, rows]) => ({
		isin,
		symbol: (rows.find((r) => r.exchange === "NSE") ?? (rows[0] as Scrip))
			.symbol,
		name: nameOf(rows) ?? isin,
		exchanges: [...new Set(rows.map((r) => r.exchange))],
	}));
}

/** The instrument for a listed share, made from the list if nobody has held it yet. */
export async function ensureListedShare(isin: string): Promise<string | null> {
	const have = await db.instruments.where({ isin }).select("id").takeOptional();
	if (have) return have.id;
	const rows = (await loadScrips()).filter((s) => s.isin === isin);
	const first = rows[0];
	if (!first) return null;
	const nse = rows.some((r) => r.exchange === "NSE");
	const created = await db.instruments
		.create({
			kind: first.kind === "etf" ? "etf" : "equity",
			isin,
			symbolCanonical: (rows.find((r) => r.exchange === "NSE") ?? first).symbol,
			name: nameOf(rows) ?? first.symbol,
			currency: "INR",
			exchangeCalendar: nse ? "NSE" : "BSE",
		})
		.select("id");
	return created.id;
}
