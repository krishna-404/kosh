import { db } from "@backend/db/db";
import { chargeOfLine } from "@connected-repo/broker-parsers/charges";
import type { LedgerLine } from "@connected-repo/broker-parsers/rows";
import {
	type ChargeParts,
	intradayShares,
	splitTradingCost,
} from "@connected-repo/finance-math/trade-charges";
import type { ChargeKind } from "@connected-repo/zod-schemas/kosh/money.zod";

// What each charge on an account was, for the series: a ledger charge's kind
// (read again by the rule that classified it), and a settlement's bill —
// what it took beyond the trades it settled — split into brokerage, taxes
// and fees, and across those trades.

/** A charge on its day: positive is money the account paid. */
export interface ChargePoint {
	date: string;
	amount: number;
	/** `trading`: what a settlement took beyond its trades; otherwise a ledger charge's kind. */
	kind: "trading" | "dp_charge" | "amc" | "other";
	/** By kind, adding up to `amount`. */
	parts: Partial<Record<ChargeKind, number>>;
	/** Some parts were worked out from the rates rather than listed by the broker. */
	worked: boolean;
	/** The shares it was on, and how much of it each. */
	shares: [instrumentId: string, amount: number][];
}

interface ChargeFlow {
	id: string;
	flowDate: string;
	amount: string;
	sourceLedgerLineId: string | null;
	classifiedEventId: string;
}

const isLedgerLine = (
	row: Record<string, unknown>,
): row is Record<string, unknown> & LedgerLine =>
	typeof row.particulars === "string" && typeof row.voucherType === "string";

/** Each ledger charge as a `ChargePoint`, with its kind and, for a DP charge, its share. */
export async function ledgerCharges(
	flows: readonly ChargeFlow[],
	traded: readonly string[],
): Promise<ChargePoint[]> {
	if (flows.length === 0) return [];
	const lineIds = flows.flatMap((f) =>
		f.sourceLedgerLineId ? [f.sourceLedgerLineId] : [],
	);
	const lines = new Map(
		(lineIds.length > 0
			? await db.rawLedgerLines
					.unscope("default")
					.where({ id: { in: lineIds } })
					.select("id", "rawRow")
			: []
		).map((l) => [l.id, l.rawRow]),
	);
	const rules = new Map(
		(
			await db.events
				.unscope("default")
				.where({ id: { in: flows.map((f) => f.classifiedEventId) } })
				.select("id", "payload")
		).map((e) => {
			const rule = (e.payload as Record<string, unknown> | null)?.rule;
			return [e.id, typeof rule === "string" ? rule : ""];
		}),
	);
	// A DP charge names its share by symbol: one the account traded.
	const bySymbol = new Map(
		(traded.length > 0
			? await db.instruments
					.where({ id: { in: [...traded] } })
					.select("id", "symbolCanonical")
			: []
		).map((i) => [i.symbolCanonical.toUpperCase(), i.id]),
	);

	return flows.map((f) => {
		const amount = -Number(f.amount);
		const row = f.sourceLedgerLineId
			? lines.get(f.sourceLedgerLineId)
			: undefined;
		const read =
			row && isLedgerLine(row)
				? chargeOfLine(rules.get(f.classifiedEventId) ?? "", row)
				: { kind: "other" as const, symbol: null };
		const kind =
			read.kind === "dp_charge" || read.kind === "amc" ? read.kind : "other";
		const share = read.symbol
			? bySymbol.get(read.symbol.toUpperCase())
			: undefined;
		return {
			date: f.flowDate,
			amount,
			kind,
			parts: { [kind]: amount },
			worked: false,
			shares: share ? [[share, amount]] : [],
		};
	});
}

interface SettledTrade {
	date: string;
	instrumentId: string;
	side: "buy" | "sell";
	quantity: number;
	value: number;
}

/**
 * A settlement's bill split by kind and across the trades it settled. Shares
 * bought and sold back the same day are taxed at the intraday rates; they
 * settle together, so the day's trades are enough to tell.
 */
export function settlementCharge(
	date: string,
	cost: number,
	trades: readonly SettledTrade[],
): { charge: ChargePoint; perTrade: number[] } {
	const intraday = intradayShares(trades);
	const split = splitTradingCost(
		cost,
		trades.map((t, i) => ({
			date: t.date,
			side: t.side,
			value: t.value,
			exchange: null,
			intraday: intraday[i] ?? 0,
			reported: null,
		})),
	);
	const total = (p: ChargeParts) =>
		Object.values(p).reduce((s: number, v) => s + (v ?? 0), 0);
	const perTrade = split.perTrade.map(total);
	const shares = new Map<string, number>();
	trades.forEach((t, i) => {
		shares.set(
			t.instrumentId,
			(shares.get(t.instrumentId) ?? 0) + (perTrade[i] ?? 0),
		);
	});
	return {
		charge: {
			date,
			amount: cost,
			kind: "trading",
			parts: split.parts,
			worked: split.worked,
			shares: [...shares],
		},
		perTrade,
	};
}
