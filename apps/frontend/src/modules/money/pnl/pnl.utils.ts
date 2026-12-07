import { formatMoney, toNumber } from "@connected-repo/ui-mui/format/money";
import type { Pnl, PnlScript } from "@connected-repo/zod-schemas/kosh/pnl.zod";
import { PNL } from "@frontend/copy/pnl.copy";
import { roundsToZero } from "../overview/overview.utils";

// The Profit and loss page's sums and lines. Pure.

export type PartKey = keyof typeof PNL.parts;

/**
 * The lines that make up what was made, each signed as it moves the total
 * (charges negative), in the order they are read. Sales and what is held
 * always; the rest only when there is something — F&O only when the header
 * counts it, which is when the server sends it.
 */
export const partLines = (parts: Pnl["parts"]): { key: PartKey; amount: number }[] => {
	const lines: { key: PartKey; amount: number; always?: boolean }[] = [
		{ key: "realised", amount: toNumber(parts.realised), always: true },
		{ key: "unrealised", amount: toNumber(parts.unrealised), always: true },
		{ key: "dividends", amount: toNumber(parts.dividends) },
		{ key: "interest", amount: toNumber(parts.interest) },
		...(parts.fno === null ? [] : [{ key: "fno" as const, amount: toNumber(parts.fno), always: true }]),
		{ key: "charges", amount: -toNumber(parts.charges) },
		{ key: "other", amount: toNumber(parts.other) },
	];
	return lines.filter((l) => l.always || !roundsToZero(l.amount)).map(({ key, amount }) => ({ key, amount }));
};

/** Scripts that lost (biggest loss first) and that made (biggest first); one that came to nothing is in neither. */
export const sidesOf = (scripts: readonly PnlScript[]): { lost: PnlScript[]; made: PnlScript[] } => {
	const sorted = [...scripts].sort((a, b) => toNumber(a.made) - toNumber(b.made));
	return {
		lost: sorted.filter((s) => toNumber(s.made) <= -0.5),
		made: sorted.filter((s) => toNumber(s.made) >= 0.5).reverse(),
	};
};

const short = (amount: number, sign: "always" | "auto" = "always") =>
	formatMoney(amount, { notation: "compact", sign });

/** "+₹4,000 from sales · +₹3,000 on what’s held · ₹300 in dividends": only the parts that are something. */
export const splitWords = (s: Pick<PnlScript, "realised" | "unrealised" | "dividends">): string => {
	const realised = toNumber(s.realised);
	const unrealised = toNumber(s.unrealised);
	const dividends = toNumber(s.dividends);
	return [
		roundsToZero(realised) ? null : PNL.split.sold(short(realised)),
		roundsToZero(unrealised) ? null : PNL.split.held(short(unrealised)),
		roundsToZero(dividends) ? null : PNL.split.dividends(short(dividends, "auto")),
	]
		.filter((part): part is string => part !== null)
		.join(" · ");
};
