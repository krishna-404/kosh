import type { AssetEntryKind } from "@connected-repo/zod-schemas/kosh/assets.zod";

type EntryAmount = { ok: true; value: number } | { ok: false; problem: "empty" | "not_an_amount" | "zero" };

/**
 * "₹1,20,000" or "6420.5" → 120000 / 6420.5. Money in, out or paid must be
 * more than 0; a value can be 0 (it is gone, or worth nothing).
 */
export const parseEntryAmount = (text: string, kind: AssetEntryKind): EntryAmount => {
	const typed = text.replace(/[\s,₹]/g, "");
	if (typed === "") return { ok: false, problem: "empty" };
	if (!/^\d{1,13}(\.\d{1,2})?$/.test(typed)) return { ok: false, problem: "not_an_amount" };
	const value = Number(typed);
	if (value === 0 && kind !== "value") return { ok: false, problem: "zero" };
	return { ok: true, value };
};
