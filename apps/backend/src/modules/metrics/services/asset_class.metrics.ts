import type { Holding } from "@connected-repo/zod-schemas/kosh/money.zod";

// What kind of thing a holding is, read from its instrument's kind and name.
// No database here.

type AssetClass = Holding["assetClass"];

export const assetClassOf = (
	kind: string,
	name: string,
	symbol: string,
): AssetClass => {
	const gold = /gold/i.test(name) || /gold/i.test(symbol);
	if (
		kind === "sgb" ||
		kind === "commodity" ||
		((kind === "etf" || kind === "mf") && gold)
	)
		return "gold";
	// A statement does not say a line is an exchange-traded fund; its name does
	// (NIFTYBEES, an "… ETF"). Listed as a share, it is still a fund.
	const fund =
		/BEES$|ETF/i.test(symbol) || /\bETF\b|exchange traded/i.test(name);
	if (kind === "equity" && fund) return gold ? "gold" : "funds";
	if (kind === "equity" || kind === "reit_invit")
		return gold ? "gold" : "stocks";
	if (kind === "etf" || kind === "mf") return "funds";
	if (kind === "bond") return "bonds";
	return "other";
};

/**
 * A commodity in the header's sense: gold or silver, held as a gold bond, an
 * ETF or a fund. Everything else a broker holds counts as equity.
 */
export function isCommodity(
	kind: string,
	name: string,
	symbol: string,
): boolean {
	if (assetClassOf(kind, name, symbol) === "gold") return true;
	const silver = /silver/i.test(name) || /silver/i.test(symbol);
	return silver && (kind === "etf" || kind === "mf" || kind === "equity");
}
