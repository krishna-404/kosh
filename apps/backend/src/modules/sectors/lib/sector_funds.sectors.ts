// What each sector is compared with by default, and how its fund is found in
// AMFI's list. Kosh tracks no index feed: like NIFTY 50, a sector's NSE index
// is priced through a fund that tracks it. Pure: no database, no network.
//
// A sector's name is the broker's (Zerodha writes "IT", "FMCG", "Banks"…), so
// each index lists the names it answers to. A sector none answers to has no
// comparison by default: Kosh never invents one, and never builds one from
// other families' holdings.

interface SectorFund {
	/** The NSE index, as it is shown: "NIFTY IT". */
	index: string;
	/** Sector names it answers to, written as `sectorKey` writes them. */
	names: readonly string[];
	/** Words a fund's name must have, and words it must not. */
	has: readonly string[];
	lacks?: readonly string[];
}

const SECTOR_FUNDS: readonly SectorFund[] = [
	{
		index: "NIFTY BANK",
		names: [
			"bank",
			"banks",
			"banking",
			"banking services",
			"banking and finance",
		],
		has: ["nifty", "bank"],
		lacks: ["psu", "private", "financial", "ex"],
	},
	{
		index: "NIFTY PSU BANK",
		names: [
			"psu bank",
			"psu banks",
			"public sector bank",
			"public sector banks",
		],
		has: ["psu", "bank"],
	},
	{
		index: "NIFTY PRIVATE BANK",
		names: [
			"private bank",
			"private banks",
			"private sector bank",
			"private sector banks",
		],
		has: ["private", "bank"],
	},
	{
		index: "NIFTY FINANCIAL SERVICES",
		names: [
			"financial services",
			"finance",
			"financials",
			"financial",
			"nbfc",
			"insurance",
		],
		has: ["nifty", "financial", "services"],
		lacks: ["ex", "25", "50"],
	},
	{
		index: "NIFTY IT",
		names: [
			"it",
			"information technology",
			"it services",
			"it software",
			"software",
			"computers software",
			"technology",
		],
		has: ["nifty", "it"],
	},
	{
		index: "NIFTY PHARMA",
		names: [
			"pharma",
			"pharmaceuticals",
			"pharmaceutical",
			"pharmaceuticals and biotechnology",
		],
		has: ["nifty", "pharma"],
	},
	{
		index: "NIFTY HEALTHCARE",
		names: ["healthcare", "health care", "hospitals", "healthcare services"],
		has: ["nifty", "healthcare"],
	},
	{
		index: "NIFTY FMCG",
		names: ["fmcg", "fast moving consumer goods", "consumer staples"],
		has: ["nifty", "fmcg"],
	},
	{
		index: "NIFTY AUTO",
		names: [
			"auto",
			"automobile",
			"automobiles",
			"automobile and auto components",
			"auto components",
			"auto ancillaries",
		],
		has: ["nifty", "auto"],
	},
	{
		index: "NIFTY METAL",
		names: [
			"metal",
			"metals",
			"metals and mining",
			"mining",
			"steel",
			"non ferrous metals",
		],
		has: ["nifty", "metal"],
	},
	{
		index: "NIFTY REALTY",
		names: ["realty", "real estate"],
		has: ["nifty", "realty"],
	},
	{
		index: "NIFTY ENERGY",
		names: ["energy", "oil and gas", "oil gas and consumable fuels", "power"],
		has: ["nifty", "energy"],
		lacks: ["new"],
	},
	{
		index: "NIFTY INFRASTRUCTURE",
		names: ["infrastructure", "construction"],
		has: ["nifty", "infrastructure"],
	},
	{
		index: "NIFTY INDIA CONSUMPTION",
		names: ["consumption", "consumer durables", "consumer discretionary"],
		has: ["nifty", "consumption"],
		lacks: ["new"],
	},
	{
		index: "NIFTY MEDIA",
		names: ["media", "media and entertainment", "entertainment"],
		has: ["nifty", "media"],
	},
];

const words = (text: string): string[] =>
	text
		.toLowerCase()
		.replace(/&/g, " and ")
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

/** A sector's name as the defaults compare it: "Oil, Gas & Consumable Fuels" → "oil gas and consumable fuels". */
export const sectorKey = (sector: string): string => words(sector).join(" ");

/** The default index for a sector, or null when it has none. */
export function defaultFundFor(sector: string): SectorFund | null {
	const key = sectorKey(sector);
	return SECTOR_FUNDS.find((f) => f.names.includes(key)) ?? null;
}

/** Plans and payouts a yardstick must not be: a regular plan's fee, a payout's cash, a fund of funds. */
const NOT_PLAIN = ["regular", "idcw", "dividend", "bonus", "payout", "fof"];

/**
 * The scheme to price an index with, from AMFI's schemes: one whose name has
 * every word the index needs and none it must not, preferring a direct-plan
 * growth index fund, then an ETF; the first by name among equals. Null when
 * AMFI lists none.
 */
export function pickFund(
	fund: SectorFund,
	schemes: readonly { code: string; name: string }[],
): { code: string; name: string } | null {
	const rank = (name: string): number | null => {
		const w = new Set(words(name));
		if (!fund.has.every((x) => w.has(x))) return null;
		if ((fund.lacks ?? []).some((x) => w.has(x))) return null;
		if (
			NOT_PLAIN.some((x) => w.has(x)) ||
			(w.has("fund") && w.has("of") && w.has("funds"))
		)
			return null;
		if (w.has("index") && w.has("direct") && w.has("growth")) return 0;
		if (w.has("etf")) return 1;
		return null;
	};
	return (
		schemes
			.map((s) => ({ ...s, rank: rank(s.name) }))
			.filter(
				(s): s is { code: string; name: string; rank: number } =>
					s.rank !== null,
			)
			.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
			.map(({ code, name }) => ({ code, name }))[0] ?? null
	);
}
